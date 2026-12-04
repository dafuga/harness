// @harness-uid u_kw7hf3onif
import type { RowFailure } from './partTester.types';
import { isUnread } from './partUnread';

/**
 * The checks a person can judge by looking at the design crop beside the built picture. Every
 * other check (render, compose, scaffold, swap, slot, and any added later) is about what a
 * picture cannot show, and is never excused.
 */
const visual: ReadonlySet<RowFailure['check']> = new Set([
	...(['picture', 'style', 'look', 'surface'] as const),
	...(['beside', 'order', 'phone', 'example'] as const)
]);

/**
 * Pure: whether a failed tier-1 row may go to the eye review. A look nobody read is a plan
 * defect no picture settles, so it is not visual either.
 */
export const isVisualRow = (failure: RowFailure) => visual.has(failure.check) && !isUnread(failure);

/** Pure: failed rows counted by check, in the order each check first appears: "1 look, 2 picture". */
export function rowKinds(rows: RowFailure[]): string {
	const counts = new Map<string, number>();
	for (const row of rows) counts.set(row.check, (counts.get(row.check) ?? 0) + 1);
	return [...counts].map(([check, count]) => `${count} ${check}`).join(', ') || 'none';
}
