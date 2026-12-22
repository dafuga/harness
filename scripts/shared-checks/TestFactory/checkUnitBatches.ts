import type { UnitJob } from '../checkUnitProtocol.types';

/**
 * A group ends with its slowest file. The slow command line files therefore run first in small
 * groups, so one of them never holds a large group.
 */
export const slowGroupFiles = 3;
export const nativeBatchFiles = 16;
const slow = (job: UnitJob) => job.testFile!.endsWith('.e2e.test.ts');
export const slowBatch = (batch: readonly UnitJob[]) => batch.every(slow);

/** Worker shares of the slow groups that run at once: 6 workers are 3 and 3, 4 are 3 and 1. */
export function slowLanes(workers: number) {
	const shares: number[] = [];
	for (let left = workers; left > 0; left -= slowGroupFiles)
		shares.push(Math.min(left, slowGroupFiles));
	return shares;
}

// Keep each workspace's Vitest config and bound memory independently of browser workers.
function grouped(jobs: UnitJob[], size: number) {
	const groups = new Map<string, UnitJob[]>();
	for (const job of jobs) {
		const workspace = job.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
		const batch = groups.get(workspace) ?? [];
		batch.push(job);
		groups.set(workspace, batch);
	}
	return [...groups.values()].flatMap((group) => {
		const batches: UnitJob[][] = [];
		for (let i = 0; i < group.length; i += size) batches.push(group.slice(i, i + size));
		return batches;
	});
}

export function nativeBatches(jobs: UnitJob[]) {
	return [
		...grouped(jobs.filter(slow), slowGroupFiles),
		...grouped(
			jobs.filter((job) => !slow(job)),
			nativeBatchFiles
		)
	];
}
