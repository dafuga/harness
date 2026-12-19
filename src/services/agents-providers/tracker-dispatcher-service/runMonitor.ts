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
import { inactive, isDueNow, matchesRequest, minute, skip } from './launchEligibility';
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
	const ended = monitorEndedSession(snapshot, run, event, clock);
	if (ended) return deferStallWhileRecovering(ended, snapshot, clock.policy);
	if (run.state === 'verifying') {
		if (!item) return skip('held', 'item missing during verification');
		return recordRun(reviseRun(run, { state: 'running' }));
	}
	return monitorRunning(snapshot, run, event, clock);
}

function monitorEndedSession(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	const { now } = clock;
	if (event.contextHandoff)
		return abandon(run, 'Managed tmux session ended for context handoff', now, event.usage);
	if (event.session !== 'lost') return undefined;
	return monitorLost(snapshot, run, event, clock);
}

function monitorLost(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	const { item } = snapshot;
	const reason = 'Managed tmux session disappeared';
	const lost = finishRun(run, { outcome: 'abandoned', reason, now: clock.now, usage: event.usage });
	const route = item && clock.policy.mapFallback?.(item, lost);
	if (item?.status === 'blocked' && route) return monitorBlocked(snapshot, run, event, clock);
	if (item && route !== undefined && item.status !== 'blocked')
		return failRun(snapshot, run, { outcome: 'abandoned', reason, usage: event.usage }, clock);
	return {
		result: { status: 'recorded' as const, run: lost },
		writes: { runs: [lost], failedRunId: run.id }
	};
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
	if (item.status === 'blocked') return monitorBlocked(snapshot, run, event, clock);
	if (event.session === 'exited' || event.exitCode != null)
		return finishExitedRun(snapshot, run, event, clock);
	// The session is still alive here, so ending the run could start a second one beside it.
	const overdue = overdueReason(run, item, event, clock);
	return skip('held', overdue ? overdue + liveOverdueSuffix : 'run still active');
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
	if (
		snapshot.item?.status === 'in_progress' &&
		clock.policy.recoverDroppedSessions &&
		clock.policy.mapFallback?.(snapshot.item, finishRun(run, { ...failure, now: clock.now })) ===
			undefined
	)
		return deferStallWhileRecovering(
			recordRun(finishRun(run, { ...failure, now: clock.now })),
			snapshot,
			clock.policy
		);
	return failRun(snapshot, run, failure, clock);
}

function monitorBlocked(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: Extract<TrackerDispatchEvent, { type: 'monitor' }>,
	clock: { policy: TrackerDispatchPolicy; now: number }
) {
	const item = snapshot.item!;
	const { policy, now } = clock;
	const failure = {
		outcome: 'blocked' as const,
		reason: blockedHoldReason(item),
		usage: event.usage
	};
	const finished = finishRun(run, { ...failure, now });
	// An explicit question holds the item for an answer. Never replace a live worker.
	if (item.awaitingAnswer || !policy.mapFallback?.(item, finished)) return recordRun(finished);
	if (event.session !== 'exited' && event.session !== 'lost' && event.exitCode == null)
		return skip('held', 'waiting for the blocked worker to exit before fallback');
	return failRun(snapshot, run, failure, clock);
}

/** A held feedback wait has its reason moved into the private review record. */
function blockedHoldReason(item: TrackerDispatchItem) {
	if (item.blockedReason?.trim()) return item.blockedReason;
	if (item.question?.trim()) return item.question;
	return item.awaitingAnswer ? 'awaiting answer' : 'run blocked';
}

function deferStallWhileRecovering(
	decision: TrackerDispatchDecision,
	{ item }: TrackerDispatchSnapshot,
	{ recoverDroppedSessions }: TrackerDispatchPolicy
): TrackerDispatchDecision {
	if (!recoverDroppedSessions || item?.status !== 'in_progress') return decision;
	return { ...decision, writes: { ...decision.writes, recoveryPending: true } };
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
	const stallMinutes = policy.stallMinutes ?? 45;
	if (now - activity <= stallMinutes * minute) return null;
	const idle = ` (no activity for over ${stallMinutes} min)`;
	if (run.eta_at != null && now > run.eta_at) return `stalled past its ETA${idle}`;
	return isDueNow(item.due, policy.timezone, now) ? `stalled past its due time${idle}` : null;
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
