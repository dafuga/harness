// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchEvent,
	TrackerDispatchItem,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerReceiptUsage,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import { inactive, matchesRequest, minute, skip } from './launchEligibility';
import { monitorCloudOutcome } from './cloudRunMonitor';
import { failRun, finishRun, recordRun, reviseRun } from './runReceipt';

export function monitorRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (run.state === 'finished') return skip('ignored', 'attempt already finished');
	if (run.state === 'queued') return monitorQueued(snapshot, run, clock);
	const { item } = snapshot;
	if (item?.deleted) return abandon(run, 'item deleted', clock.now);
	if (item?.status === 'done') return monitorDone(snapshot, run, event, clock);
	const cloud = monitorCloudOutcome(snapshot, run, event, clock);
	if (cloud) return cloud;
	const ended = monitorEndedSession(run, event, clock.now);
	if (ended) return ended;
	return monitorActiveRun(snapshot, run, event, clock);
}

function monitorActiveRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (run.state === 'verifying') {
		if (!snapshot.item) return skip('held', 'item missing during verification');
		return recordRun(reviseRun(run, { state: 'running' }));
	}
	return monitorRunning(snapshot, run, event, clock);
}

function monitorEndedSession(
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	now: number
) {
	if (event.contextHandoff)
		return abandon(run, 'Managed tmux session ended for context handoff', now, event.usage);
	return event.session === 'lost' ? abandonLost(run, now, event.usage) : undefined;
}

function monitorQueued(
	{ item }: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (!item) {
		const expired = now - run.queued_at > (policy.maxRunMinutes ?? 480) * minute;
		return expired ? abandon(run, 'item missing', now) : skip('held', 'item missing');
	}
	if (inactive(item) || !matchesRequest(item, run, policy)) {
		return abandon(run, 'item inactive or launch request changed', now);
	}
	return skip('held', 'awaiting runner observation');
}

function monitorDone(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	{ now }: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (snapshot.item?.closedBySource) return abandon(run, 'linked source closed the item', now);
	const verificationFor = snapshot.item?.completionVersion;
	if (run.state === 'verifying' && run.verificationFor === verificationFor) {
		return skip('held', 'waiting for verification result');
	}
	if (event.verify || run.state === 'verifying')
		return recordRun(reviseRun(run, { state: 'verifying', verificationFor }));
	return completeRun(snapshot, run, { now, usage: event.usage });
}

function monitorRunning(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	const { item } = snapshot;
	const { policy, now } = clock;
	if (!item) {
		return event.session === 'exited' || pastRunCap(run, policy, now)
			? abandon(run, 'item missing', now)
			: skip('held', 'item missing');
	}
	if (item.status === 'blocked') {
		return recordRun(
			finishRun(run, {
				outcome: 'blocked',
				reason: item.blockedReason ?? null,
				now,
				usage: event.usage
			})
		);
	}
	if (event.session === 'exited' || event.exitCode != null)
		return finishExitedRun(snapshot, run, event, clock);
	const cloud = cloudIdentityUpdate(run, event);
	if (cloud) return cloud;
	// The session is still alive here, so ending the run could start a second one beside it.
	const overdue = overdueReason(run, item, event, clock);
	return skip('held', overdue ? overdue + liveOverdueSuffix : 'run still active');
}

function cloudIdentityUpdate(
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>
) {
	if (!event.cloudSessionId || event.cloudSessionId === run.cloud_session_id) return undefined;
	return recordRun(
		reviseRun(run, {
			cloud_session_id: event.cloudSessionId,
			...(event.cloudUrl && { cloud_url: event.cloudUrl })
		})
	);
}

export const liveOverdueSuffix = '; its session is still alive';

function finishExitedRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	const code = event.exitCode;
	const exit = `session exited without tracker done${code == null ? '' : ` (exit ${code})`}`;
	const reason = event.diagnostic ? `${exit}: ${event.diagnostic}` : exit;
	const failure = { outcome: 'failed', reason, exitCode: code, usage: event.usage } as const;
	if (snapshot.item?.status === 'in_progress' && clock.policy.recoverDroppedSessions)
		return recordRun(finishRun(run, { ...failure, now: clock.now }));
	return failRun(snapshot, run, failure, clock);
}

function overdueReason(
	run: TrackerRunReceipt,
	item: TrackerDispatchItem,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
) {
	if (pastRunCap(run, policy, now)) return `ran past the ${policy.maxRunMinutes ?? 480} min cap`;
	if (event.idleReview && item.awaitingAnswer) return null;
	const activity = lastActivity(run, item, event.activityAt);
	if (
		run.eta_at == null ||
		now <= run.eta_at ||
		now - activity <= (policy.stallMinutes ?? 45) * minute
	)
		return null;
	return `stalled past its ETA (no activity for over ${policy.stallMinutes ?? 45} min)`;
}

function lastActivity(run: TrackerRunReceipt, item: TrackerDispatchItem, activityAt = 0) {
	return Math.max(activityAt, item.updatedAt ?? 0, activeSince(run));
}

function activeSince(run: TrackerRunReceipt) {
	return run.resumed_at ?? run.started_at ?? run.queued_at;
}

function pastRunCap(run: TrackerRunReceipt, policy: TrackerDispatchPolicy, now: number) {
	return now - activeSince(run) > (policy.maxRunMinutes ?? 480) * minute;
}

function abandonLost(
	run: TrackerRunReceipt,
	now: number,
	usage?: TrackerReceiptUsage
): TrackerDispatchDecision {
	const lost = finishRun(run, {
		outcome: 'abandoned',
		reason: 'Managed tmux session disappeared',
		now,
		usage
	});
	return {
		result: { status: 'recorded', run: lost },
		writes: { runs: [lost], failedRunId: run.id }
	};
}

function abandon(run: TrackerRunReceipt, reason: string, now: number, usage?: TrackerReceiptUsage) {
	return recordRun(finishRun(run, { outcome: 'abandoned', reason, now, usage }));
}

export function completeRun(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ now, usage }: { now: number; usage?: TrackerReceiptUsage }
): TrackerDispatchDecision {
	const finished = finishRun(run, { outcome: 'done', reason: null, now, usage });
	const redone = snapshot.runs
		.filter((prior) => canCredit(prior, run))
		.map((prior) => reviseRun(prior, { redone_by: run.rung }));
	return { result: { status: 'recorded', run: finished }, writes: { runs: [finished, ...redone] } };
}

function canCredit(prior: TrackerRunReceipt, run: TrackerRunReceipt) {
	return (
		prior.node === run.node &&
		prior.revision >= 0 &&
		prior.id < run.id &&
		!prior.redone_by &&
		(prior.outcome === 'failed' || prior.outcome === 'rejected' || prior.outcome === 'timed_out')
	);
}
