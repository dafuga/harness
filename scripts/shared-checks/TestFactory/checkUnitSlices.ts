/** A group of one worker holds at most this many files before the count is chosen again. */
export const smallestSlice = 8;

/**
 * A running Vitest process cannot change its worker count, so a group runs in slices and the
 * count is chosen again before each one.
 */
export async function runSliced<Job, Row>(
	jobs: readonly Job[],
	workersFor: (left: number) => Promise<number>,
	run: (slice: Job[], workers: number) => Promise<Row[]>
) {
	const rows: Row[] = [];
	for (let at = 0; at < jobs.length; ) {
		const workers = await workersFor(jobs.length - at);
		const slice = jobs.slice(at, at + Math.max(smallestSlice, workers * 4));
		at += slice.length;
		rows.push(...(await run(slice, workers)));
	}
	return rows;
}
