// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchEvent,
	TrackerDispatchSnapshot,
	TrackerReceiptUsage,
	TrackerRunReceipt
} from '../TrackerDispatcherService.types';
import type { StopClock } from './runStop.types';
import { hasOpenSession, matchesRequest, skip } from './launchEligibility';
import { finishRun, queueRun, recordRun, reviseRun } from './runReceipt';

/** Record a graceful stop for one exact generation. A repeat request for the same generation is ignored. */
export function requestStop(
	run: TrackerRunReceipt,
	reason: string,
	{ now }: StopClock
): TrackerDispatchDecision {
	if (run.state === 'finished') return skip('ignored', 'attempt already finished');
	if (run.stop_requested_at !== undefined)
		return skip('ignored', 'stop already requested for this attempt');
	if (run.state === 'queued')
		return skip('held', 'attempt has not started; withdraw the queued launch instead');
	const text = reason.trim();
	if (!text) return skip('conflict', 'a stop needs a reason');
	return recordRun(reviseRun(run, { stop_requested_at: now, stop_reason: text.slice(0, 200) }));
}

/** Record that the graceful interrupt reached the exact pane; a repeat for the same generation is ignored. */
export function signalStop(run: TrackerRunReceipt, { now }: StopClock): TrackerDispatchDecision {
	if (run.state === 'finished' || run.stop_requested_at === undefined)
		return skip('ignored', 'no stop request is pending for this attempt');
	if (run.stop_signalled_at !== undefined)
		return skip('ignored', 'interrupt already sent for this attempt');
	return recordRun(reviseRun(run, { stop_signalled_at: now }));
}

/** Escalation force-closes the pane, so it needs a separate confirmation from the operator. */
export function escalateStop(
	run: TrackerRunReceipt,
	confirmed: boolean,
	{ now }: StopClock
): TrackerDispatchDecision {
	const pending = run.stop_requested_at !== undefined && run.state !== 'finished';
	if (!pending) return skip('ignored', 'no stop request is pending for this attempt');
	if (run.stop_escalated_at !== undefined)
		return skip('ignored', 'escalation already recorded for this attempt');
	if (!confirmed) return skip('held', 'escalation needs a separate confirmation');
	return recordRun(reviseRun(run, { stop_escalated_at: now }));
}

/** Runs with a pending stop never auto-retry; they finish as stopped when the session is gone. */
export function monitorStopping(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: {
		session: 'live' | 'exited' | 'lost' | 'unknown';
		exitCode?: number | null;
		usage?: TrackerReceiptUsage;
	},
	clock: StopClock
): TrackerDispatchDecision {
	const gone = event.session === 'exited' || event.session === 'lost' || event.exitCode != null;
	if (gone) return finishStopped(snapshot, run, event, clock);
	if (run.stop_escalated_at === undefined)
		return skip('held', 'stop requested; waiting for graceful exit');
	if (run.stop_residual) return skip('held', 'residual session still live after escalation');
	return recordRun(reviseRun(run, { stop_residual: true }));
}

function finishStopped(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: { exitCode?: number | null; usage?: TrackerReceiptUsage },
	{ now, policy }: StopClock
): TrackerDispatchDecision {
	const { item } = snapshot;
	const reason = `stopped: ${run.stop_reason ?? 'no reason recorded'}`;
	const finished = finishRun(run, {
		outcome: 'stopped',
		reason,
		now,
		exitCode: event.exitCode,
		usage: event.usage
	});
	if (!item || item.deleted || item.status === 'done' || !matchesRequest(item, run, policy))
		return recordRun(finished);
	return recordRun(finished, {
		status: 'blocked',
		awaitingAnswer: true,
		answeredCurrentBlock: false,
		blockedReason: `${reason}; resume explicitly to continue`
	});
}

export function transitionStop(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	event: TrackerDispatchEvent,
	clock: StopClock
): TrackerDispatchDecision {
	if (event.type === 'stop-request') return requestStop(run, event.reason, clock);
	if (event.type === 'stop-signalled') return signalStop(run, clock);
	if (event.type === 'stop-escalate') return escalateStop(run, event.confirmed, clock);
	if (event.type === 'stop-resume') return resumeStopped(snapshot, run, clock);
	return skip('ignored', 'unknown stop event');
}

/** An explicit resume queues a new attempt for the same launch token; the caller then prepares it. */
export function resumeStopped(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	clock: StopClock
): TrackerDispatchDecision {
	const { item } = snapshot;
	if (run.state !== 'finished' || run.outcome !== 'stopped')
		return skip('ignored', 'attempt was not stopped');
	if (!item || item.deleted || item.status === 'done')
		return skip('conflict', 'item is not resumable');
	const refused = resumeRefusal(snapshot, run, clock);
	if (refused) return refused;
	if (run.cli === 'none') return skip('conflict', 'attempt has no runner selection');
	const pick = {
		rung: {
			id: run.rung,
			cli: run.cli,
			model: run.model,
			effort: run.effort,
			pinned: run.pinned
		},
		kind: run.kind ?? item.kind,
		reason: `resumed after stop of attempt ${run.id}`
	};
	const retry = queueRun(
		snapshot,
		{ item, token: run.auto_token, pick, previous: run },
		clock.policy,
		clock.now
	);
	return {
		result: { status: 'recorded', run, retry },
		writes: {
			runs: [retry],
			item: { status: 'in_progress', awaitingAnswer: false, blockedReason: null }
		}
	};
}

function resumeRefusal(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ now, policy }: StopClock
): TrackerDispatchDecision | undefined {
	const { item, runs } = snapshot;
	if (runs.some((later) => later.node === run.node && later.id > run.id))
		return skip('conflict', 'a later attempt already exists for this launch');
	if (item?.launch?.token !== run.auto_token)
		return skip('conflict', 'launch request changed; request a new launch');
	if (hasOpenSession(snapshot, policy, now, run))
		return skip('held', 'a session is still open for this item');
	return undefined;
}
