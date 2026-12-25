// @harness-uid u_bl6xl2h4a3
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import { cosReviewSession } from '../../../utils/projects-sessions/trackerCosReviewHandoff';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { isLiveTmuxSession } from './trackerExpectedWait';
import { recordWatchdogAlert } from './trackerHostWatchdogAlerts';

export const cosReviewWaitAlertKind = 'cos-review-wait';

type ReviewItem = Pick<
	TrackerItem,
	'id' | 'status' | 'blocked_reason' | 'blocked_owner' | 'blocked_recheck_at'
>;

/**
 * A Chief of Staff PR review handoff (`CoS: review by cos-<id>, then CoS merges`) is a planned
 * wait, never a stall. While its reviewer session is live, or an owner holds it before its
 * recheck, nothing is reported. Missing or expired ownership alerts Chief of Staff once. Either
 * way no retro is filed: true means this module handled the report.
 */
export function cosReviewHandlesReport(
	store: TrackerPersistenceService,
	item: ReviewItem,
	reason: string,
	now: number
): boolean {
	const session = cosReviewSession(reason) ?? cosReviewSession(item.blocked_reason);
	if (!session) return false;
	if (item.status === 'blocked') checkReview(store, item, session, now);
	return true;
}

/** Alert once for every blocked review handoff whose ownership lapsed without a new event. */
export function sweepCosReviewWaits(store: TrackerPersistenceService, now = store.now()): void {
	const ids = store.database
		.prepare(
			`SELECT id FROM items WHERE deleted = 0 AND title IS NOT NULL AND status = 'blocked'
			AND blocked_reason LIKE '%review%cos-%'`
		)
		.all() as { id: string }[];
	const items = new TrackerItemReadRepository(store.database, store.now);
	for (const { id } of ids) {
		const item = items.getStored(id);
		const session = cosReviewSession(item.blocked_reason);
		if (session) checkReview(store, item, session, now);
	}
}

function checkReview(
	store: TrackerPersistenceService,
	item: ReviewItem,
	session: string,
	now: number
): void {
	if (isLiveTmuxSession(store, [session], now)) return;
	const recheck = item.blocked_recheck_at ? Date.parse(item.blocked_recheck_at) : NaN;
	if (item.blocked_owner && recheck > now) return;
	const identity = `${session}:${item.blocked_owner ?? ''}:${item.blocked_recheck_at ?? ''}`;
	const seenKey = `cos_review_alerted:${item.id}`;
	// Acknowledging an alert removes it, so the alert keeps its own receipt.
	if (store.getMeta(seenKey) === identity) return;
	const lapse = item.blocked_owner
		? Number.isFinite(recheck)
			? `passed its recheck at ${item.blocked_recheck_at}`
			: 'has no recheck time'
		: 'has no owner';
	recordWatchdogAlert(
		store,
		{
			itemId: item.id,
			kind: cosReviewWaitAlertKind,
			reason:
				`Chief of Staff review of ${item.id.slice(0, 6)} in ${session} ${lapse}, and ${session} ` +
				`is not running. Finish the review and merge, or block it again with an owner and a ` +
				`recheck time. No retro was filed.`,
			identity,
			persist: () => store.writeMeta({ [seenKey]: identity })
		},
		now
	);
}
