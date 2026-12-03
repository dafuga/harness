// @harness-uid u_xba7ieg4je
import { isTrackerBlockedOnDaniel } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { readChiefReview } from '../tracker-operation-repository/chiefReviewFields';
import type { TrackerDigestItem, TrackerItemRow } from '../TrackerItemReadRepository.types';
import { mentionsItemId } from '../../../services/projects-sessions/tracker-local-api-service/notifyBlockedWaitersOnDone';

const blockedOnCosPattern =
	/\b(?:waiting (?:on|for)|blocked (?:on|by))\s+(?:the\s+)?(?:chief of staff|cos)\b|\bchief of staff\b/i;

/**
 * List items waiting on Chief of Staff: held asks awaiting CoS review, blockers naming CoS,
 * and blocked items whose block reason names an item that is already done.
 */
export function listBlockedOnCos(
	rows: readonly TrackerItemRow[],
	itemsById: ReadonlyMap<string, TrackerDigestItem>,
	extraDoneIds: readonly string[] = []
): TrackerDigestItem[] {
	const doneIds = Array.from(
		new Set([
			...extraDoneIds,
			...rows.filter((row) => row.status === 'done' && !row.deleted).map((row) => row.id)
		])
	);
	const result: TrackerDigestItem[] = [];
	for (const row of rows) {
		if (row.status === 'done' || row.status === 'ignored' || row.deleted) continue;
		const item = itemsById.get(row.id);
		if (!item) continue;
		const reason = cosBlockReason(row, doneIds);
		if (!reason) continue;
		result.push(item.blocked_reason ? item : { ...item, blocked_reason: reason });
	}
	return result.sort((a, b) => (a.updated_at ?? '').localeCompare(b.updated_at ?? ''));
}

function cosBlockReason(row: TrackerItemRow, doneIds: readonly string[]): string | null {
	const review = readChiefReview(row.chief_review);
	if (review && review.mode !== 'approved') return 'awaiting Chief of Staff review';
	if (row.status !== 'blocked' || !row.blocked_reason) return null;
	if (!isTrackerBlockedOnDaniel(row.blocked_reason) && blockedOnCosPattern.test(row.blocked_reason))
		return row.blocked_reason;
	const doneBlocker = doneIds.find((id) => id !== row.id && mentionsItemId(row.blocked_reason, id));
	if (doneBlocker) return `${row.blocked_reason} (blocker ${doneBlocker.slice(0, 6)} is done)`;
	return null;
}
