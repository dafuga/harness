// @harness-uid u_kw7hf3onif
import type { BuildRows, PartLookGap } from '../buildPartRows.types';
import type { PartJudgeInput, RowFailure } from './partTester.types';

const shownIds = 6;

/** How the failed check of a look nobody read starts: reports and receipts find it by this. */
export const unreadSeen = "the design's look could not be read for";

const expected =
	"the design's look read by script for every design element of this part; when it was not, that is a plan/contract defect the worker cannot fix: re-plan the page";

/** Pure: a part whose design elements moved, in words: how many were not read, and why. */
export function lookGapSeen({ ids, crop, why }: PartLookGap): string {
	const more = ids.length > shownIds ? `, and ${ids.length - shownIds} more` : '';
	const own = crop
		? '; its own crop is one of them, so the icons, colours, boxes and struck texts of the crop were not read'
		: '';
	return `${unreadSeen} ${ids.length} of this part's design elements (${ids.slice(0, shownIds).join(', ')}${more}): ${why}${own}`;
}

/**
 * Pure: the failed checks of a look the contract stage did not read: all of it, or some of the
 * part's elements. A look nobody read is never a pass: nothing shows the part matches its design.
 */
export function unreadFailures(
	{ look, rows, target }: Pick<PartJudgeInput, 'look' | 'rows' | 'target'>,
	viewport: string
): RowFailure[] {
	const failed = { check: 'look' as const, viewport, expected };
	const whole = `${unreadSeen} any element of this part: ${look}`;
	const gap = rows.unread;
	return [
		...(look ? [{ row: target, ...failed, seen: whole }] : []),
		...(gap ? [{ row: gap.ids[0] ?? target, ...failed, seen: lookGapSeen(gap) }] : [])
	];
}

/** Pure: whether a failed check is a look that was not read: a plan defect, not the part's. */
export const isUnread = (failure: RowFailure) =>
	failure.check === 'look' && failure.seen.startsWith(unreadSeen);

const unstamped =
	'these rows carry no record that the contract stage read the approved design (rows made by hand or by an older build)';

/**
 * Pure: why no look of these rows can be judged: the reason the build gave, or that the rows do
 * not say what was read for them. Not judged is a fail, never a pass.
 */
export const lookReason = ({ look, read }: Pick<BuildRows, 'look' | 'read'>) =>
	look ?? (read?.blob && read.viewport ? undefined : unstamped);
