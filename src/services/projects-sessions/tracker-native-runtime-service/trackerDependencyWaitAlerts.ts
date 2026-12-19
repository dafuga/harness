// @harness-uid u_bl6xl2h4a3
import {
	describeTrackerScheduleHold,
	trackerScheduleHold
} from '../../../utils/projects-sessions/trackerScheduleHold';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import type { TrackerDependencyEvaluation } from './trackerDependencyWaits';

export const dependencyWaitAlertKind = 'dependency-wait';

interface UpstreamHoldRow {
	schedule_off: string | null;
	schedule_never?: string | null;
	schedule_hold_reason?: string | null;
	legacy_adapter_manual?: number | null;
	clocks: string;
	created_at: string | null;
	updated_at: string | null;
	parked_until?: string | null;
}

/** The explicit hold on the upstream item itself: its schedule hold, else a future parked_until. */
export function upstreamHoldOf(
	row: UpstreamHoldRow,
	now: number
): { reason: string; until: string | null } | null {
	const schedule = trackerScheduleHold(row, now);
	if (schedule) return schedule;
	if (row.parked_until && Date.parse(row.parked_until) > now)
		return { reason: `parked until ${row.parked_until}`, until: row.parked_until };
	return null;
}

/** Surface exactly one actionable watchdog alert for a missed, stale or failed wait. */
export function alertDependencyWait(
	store: TrackerPersistenceService,
	itemId: string,
	evaluation: TrackerDependencyEvaluation,
	now: number
): void {
	const { wait, upstream, upstreamHold, latestFinished } = evaluation;
	const owner = wait.owner ?? 'Chief of Staff';
	if (!upstream) {
		recordWatchdogAlert(
			store,
			{
				itemId,
				kind: dependencyWaitAlertKind,
				key: `${itemId}:${dependencyWaitAlertKind}`,
				reason:
					`Dependency wait on ${wait.ref} is unresolved: the upstream item was not found ` +
					`or its prefix is ambiguous, so no upstream run can be verified. ` +
					`Owner: ${owner}. Item ${itemId.slice(0, 6)} stays blocked; ` +
					'fix the blocker ref or update the blocker.',
				identity: `${wait.ref}:unresolved:${wait.recheckAt ?? 'none'}`
			},
			now
		);
		return;
	}
	const closing = upstreamHold
		? `the upstream hold (${describeTrackerScheduleHold(upstreamHold)}) must expire or be lifted first; do not relaunch over it`
		: 'then update the blocker or relaunch the owner';
	const latestKey = latestFinished
		? `${latestFinished.node}:${latestFinished.id}:${latestFinished.outcome ?? 'finished'}`
		: 'none';
	const holdKey = upstreamHold
		? `${upstreamHold.reason}|${upstreamHold.until ?? 'none'}`
		: 'no-hold';
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: dependencyWaitAlertKind,
			key: `${itemId}:${dependencyWaitAlertKind}`,
			reason:
				`Dependency wait on ${upstream.id.slice(0, 6)} is ${evaluation.state}: ${dependencyWaitDetail(evaluation, now)}. ` +
				`Owner: ${owner}. Item ${itemId.slice(0, 6)} stays blocked; check the upstream item, ${closing}.`,
			identity: `${upstream.id}:${latestKey}:${wait.recheckAt ?? 'none'}:${evaluation.state}:${holdKey}`
		},
		now
	);
}

function dependencyWaitDetail(evaluation: TrackerDependencyEvaluation, now: number): string {
	const { wait, upstream, upstreamHold, latestFinished } = evaluation;
	const runLabel = latestFinished
		? `latest run #${latestFinished.id} on ${latestFinished.node} ended ${latestFinished.outcome ?? 'finished'}${latestFinished.failure_reason ? `: ${latestFinished.failure_reason}` : ''}`
		: 'upstream run missing (no run recorded yet)';
	let detail: string;
	if (evaluation.state === 'missed')
		detail = `recheck time ${new Date(wait.recheckAt ?? now).toISOString()} passed; ${runLabel}`;
	else if (evaluation.state === 'failed') detail = runLabel;
	else detail = `no live upstream run; ${runLabel}`;
	if (upstream && upstreamHold)
		detail += `; upstream ${upstream.id.slice(0, 6)} is held (${describeTrackerScheduleHold(upstreamHold)})`;
	return detail;
}
