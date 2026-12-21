import type { UnitJob } from '../checkUnitProtocol.types';

/** Small enough to finish well inside the time limit on one worker, and to share between computers. */
export const nativeBatchFiles = 24;

// Keep each workspace's Vitest config and bound memory independently of browser workers.
export function nativeBatches(jobs: UnitJob[]) {
	const groups = new Map<string, UnitJob[]>();
	for (const job of jobs) {
		const workspace = job.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
		const batch = groups.get(workspace) ?? [];
		batch.push(job);
		groups.set(workspace, batch);
	}
	return [...groups.values()].flatMap((group) => {
		const batches: UnitJob[][] = [];
		for (let i = 0; i < group.length; i += nativeBatchFiles)
			batches.push(group.slice(i, i + nativeBatchFiles));
		return batches;
	});
}
