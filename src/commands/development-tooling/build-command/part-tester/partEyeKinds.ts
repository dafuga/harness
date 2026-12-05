// @harness-uid u_kw7hf3onif
import type { PartReport, RowFailure } from './partTester.types';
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
export const isVisualRow = (failure: RowFailure) =>
	visual.has(failure.check) && !isUnread(failure) && !unpaired(failure);

/** A stored report's dark rows and tablet rows are in no pair of pictures a later review reads. */
const unpaired = ({ theme, size }: RowFailure) => theme === 'dark' || size === 'tablet';

const rendered = /\.(?:example|phone|swap)-(\d+)x\d+\.png$/;
const width = (viewport: string) => Number.parseInt(viewport, 10) || 0;

/**
 * Pure: the failed rows the picture pair cannot show: those measured at a narrower screen than
 * the pair was pictured at, as the phone rows of a desktop part are. The pair is pictured at
 * the widest screen the part was rendered or judged at; a part designed at phone size has no
 * wider one, so its rows are all in its pictures. Such a row is never excused by eye.
 */
export function offPictureRows({
	failures,
	screenshots = []
}: Pick<PartReport, 'failures'> & Partial<Pick<PartReport, 'screenshots'>>): RowFailure[] {
	const shots = screenshots.flatMap((shot) => rendered.exec(shot)?.[1] ?? []).map(Number);
	const widest = Math.max(0, ...shots, ...failures.map((row) => width(row.viewport)));
	return failures.filter((row) => width(row.viewport) < widest);
}

/** Pure: failed rows counted by check, in the order each check first appears: "1 look, 2 picture". */
export function rowKinds(rows: RowFailure[]): string {
	const counts = new Map<string, number>();
	for (const row of rows) counts.set(row.check, (counts.get(row.check) ?? 0) + 1);
	return [...counts].map(([check, count]) => `${count} ${check}`).join(', ') || 'none';
}
