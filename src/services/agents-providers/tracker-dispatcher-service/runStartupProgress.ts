// @harness-uid u_rzpjc6wqqy
import type {
	TrackerDispatchDecision,
	TrackerDispatchPolicy,
	TrackerDispatchSnapshot,
	TrackerRunReceipt,
	TrackerStartupPhase
} from '../TrackerDispatcherService.types';
import {
	attemptKey,
	inactive,
	matchesRequest,
	minute,
	schedulingHold,
	skip
} from './launchEligibility';
import { recordRun, reviseRun } from './runReceipt';

// Give an interrupted host start time to publish its session evidence.
export const launchStartupGrace = 5 * minute;
/** Warn Chief of Staff this long after dispatch if startup is still unacknowledged. */
export const launchStartupWarningAfter = launchStartupGrace - minute;

/** Last observed startup phase, derived for receipts written before phase tracking. */
export function startupPhaseOf(run: TrackerRunReceipt): string {
	if (run.startup_phase) return run.startup_phase;
	if (run.dispatch_at === undefined) return 'queued';
	return run.failure_reason ? 'startup-failed' : 'awaiting-evidence';
}

export function cancelledBeforeStart(
	item: TrackerDispatchSnapshot['item'],
	run: TrackerRunReceipt
) {
	return !item || inactive(item) || item.launch?.token !== run.auto_token;
}

/** The enriched failure for a reservation whose startup grace elapsed with no session. */
export function expiredStart(run: TrackerRunReceipt, now: number) {
	const waited = Math.max(0, Math.round((now - (run.dispatch_at ?? run.queued_at)) / minute));
	const cause = run.failure_reason ?? 'no host startup acknowledgment';
	const reason = `launch expired before startup: ${cause} (phase: ${startupPhaseOf(run)}, waited ${waited}m)`;
	return { outcome: 'abandoned', reason, now, startupPhase: 'expired' } as const;
}

/**
 * Record that a dispatched reservation still has no startup evidence. Past the
 * warning threshold this raises one deduplicated Chief of Staff alert; cancelled
 * or held launches are ignored so they never warn.
 */
export function recordStartupProgress(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
): TrackerDispatchDecision {
	if (run.state !== 'queued' || run.dispatch_at === undefined)
		return skip('ignored', 'attempt is no longer an unstarted launch');
	const dispatchAt = run.dispatch_at;
	const hold = startupProgressHold(snapshot, run, { policy, now });
	if (hold) return skip('ignored', hold);
	const phase = nextStartupPhase(run, dispatchAt, now);
	if (!phase) return { result: { status: 'recorded', run } };
	const revised = reviseRun(run, { startup_phase: phase, startup_phase_at: now });
	if (phase !== 'startup-stalled') return recordRun(revised);
	return {
		result: { status: 'recorded', run: revised },
		writes: { runs: [revised], cosAlert: startupStalledAlert(run, dispatchAt) }
	};
}

function startupProgressHold(
	snapshot: TrackerDispatchSnapshot,
	run: TrackerRunReceipt,
	{ policy, now }: { policy: TrackerDispatchPolicy; now: number }
): string | null {
	const { item } = snapshot;
	if (
		!item ||
		cancelledBeforeStart(item, run) ||
		!matchesRequest(item, run, policy) ||
		schedulingHold(item, now)
	)
		return 'launch cancelled or held before startup';
	return null;
}

function nextStartupPhase(
	run: TrackerRunReceipt,
	dispatchAt: number,
	now: number
): TrackerStartupPhase | null {
	if (run.startup_phase === 'startup-stalled') return null;
	if (now - dispatchAt >= launchStartupWarningAfter) return 'startup-stalled';
	if (run.startup_phase === 'awaiting-evidence' || run.startup_phase === 'startup-failed')
		return null;
	return 'awaiting-evidence';
}

function startupStalledAlert(run: TrackerRunReceipt, dispatchAt: number) {
	return {
		kind: 'cos-message',
		key: `${run.item_id}:startup-not-acknowledged:${run.id}`,
		identity: attemptKey(run),
		reason:
			`Run #${run.id} on ${run.node} has not acknowledged startup ` +
			`(phase: ${startupPhaseOf(run)}); launch expires before startup at ` +
			`${new Date(dispatchAt + launchStartupGrace).toISOString()} if the host does not ` +
			`publish session evidence. Chief of Staff, check host startup for item ${run.item_id}.`,
		host: run.node
	};
}
