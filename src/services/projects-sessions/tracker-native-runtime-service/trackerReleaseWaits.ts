// @harness-uid u_bl6xl2h4a3
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import { isPilotReviewWait } from './trackerExpectedWait';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { dependencyWaitAlertKind } from './trackerDependencyReport';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import type { TrackerDependencyWaitItem } from './trackerDependencyWaits.types';

const waitingPrefix = /^waiting (?:on|for)\b/i;
const releaseWaitSignal =
	/\b(?:pr\s*#\d+|#\d+|merge|land(?:ing)?|release|install|deploy|cutover|rollout)\b/i;

export interface StructuredReleaseWait {
	owner: string;
	recheckAt: number;
	reason: string;
}

function isReleaseWaitReason(reason: string): boolean {
	return waitingPrefix.test(reason) && releaseWaitSignal.test(reason);
}

/**
 * Parse a structured release/PR/install wait (named `blocked_owner` + valid `blocked_recheck_at`,
 * without an upstream tracker item id) so it routes to its owner instead of launching a generic retro.
 */
export function structuredReleaseWaitFor(
	item: TrackerDependencyWaitItem
): StructuredReleaseWait | undefined {
	if (item.blocked_on?.trim()) return undefined;
	const owner = item.blocked_owner?.trim();
	const reason = item.blocked_reason?.trim();
	const recheckAt = item.blocked_recheck_at ? Date.parse(item.blocked_recheck_at) : NaN;
	if (!owner || !reason || !Number.isFinite(recheckAt) || !isReleaseWaitReason(reason))
		return undefined;
	return { owner, recheckAt, reason };
}

const pilotReviewDelay = 30 * 60_000;

/** Sweep owner checkpoints without an upstream item. A reminder never releases a hold. */
export function sweepReleaseWait(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem & { clocks?: string | null },
	now: number
): void {
	const reason = item.blocked_reason?.trim();
	if (!item.blocked_on && reason && isPilotReviewWait(reason)) {
		const clocks = JSON.parse(item.clocks ?? '{}');
		const blockedAt = trackerClockMilliseconds(clocks.blocked_reason ?? '');
		const due = item.blocked_recheck_at
			? Date.parse(item.blocked_recheck_at)
			: blockedAt && blockedAt + pilotReviewDelay;
		if (due && now >= due) {
			const owner = item.blocked_owner?.trim() || 'Chief of Staff';
			recordWatchdogAlert(
				store,
				{
					itemId: item.id,
					kind: dependencyWaitAlertKind,
					key: `${item.id}:pilot-review`,
					reason: `${owner}, please review the pilot (${reason}). The item stays blocked pending approval.`,
					identity: `pilot:${clocks.blocked_reason}:${due}`
				},
				now
			);
		}
		return;
	}
	const wait = structuredReleaseWaitFor(item);
	if (wait && now >= wait.recheckAt) alertReleaseWait(store, item.id, wait, now);
}

/**
 * Handle a stall report for a structured release wait: stay quiet before the recheck checkpoint,
 * and route one watchdog alert to the named owner once the recheck passes instead of a retro.
 */
export function releaseWaitHandlesReport(
	store: TrackerPersistenceService,
	item: TrackerDependencyWaitItem,
	now: number
): boolean {
	const wait = structuredReleaseWaitFor(item);
	if (!wait) return false;
	if (item.status && item.status !== 'blocked') return true;
	if (now < wait.recheckAt) return true;
	alertReleaseWait(store, item.id, wait, now);
	return true;
}

/** Route an overdue structured release wait to its named owner once per recheck checkpoint. */
export function alertReleaseWait(
	store: TrackerPersistenceService,
	itemId: string,
	wait: StructuredReleaseWait,
	now: number
): void {
	const short = itemId.slice(0, 6);
	const recheckIso = new Date(wait.recheckAt).toISOString();
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: dependencyWaitAlertKind,
			key: `${itemId}:release-wait`,
			reason:
				`Release wait is missed (${wait.reason}): recheck time ${recheckIso} passed. ` +
				`Owner: ${wait.owner}. Item ${short} stays blocked; check the release gate or PR status, ` +
				'then update the blocker or relaunch the owner.',
			identity: `release:${recheckIso}:${wait.reason}`
		},
		now
	);
}
