import { prepareCheckout } from './checkUnitPrepare';
import { nativeBatches, slowBatch, slowLanes } from './checkUnitBatches';
import { sweep } from './checkUnitEvents';
import { runWorkspace } from './checkUnitWorkspace';
import { runSliced } from './checkUnitSlices';
import { realpathSync } from 'node:fs';
import type { UnitJob, Receipt } from '../checkUnitProtocol.types';
import { nativeWorkerLimit } from './checkUnitWorkerCount';

export async function runVitestFiles(
	root: string,
	jobs: UnitJob[],
	cap = () => Infinity,
	peerPin?: string
) {
	// A run of pictures alone has no file to test, so it must not pay for a build.
	if (!jobs.length) return [];
	await prepareCheckout(root);
	const queue = nativeBatches(jobs);
	const context = sweep.getStore();
	if (context) {
		context.groups.total += queue.length;
		context.files.total += jobs.length;
	}
	const rows: Receipt[] = [];
	const runGroup = async (batch: UnitJob[], limit: () => number) => {
		const workspace = batch[0]!.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
		rows.push(
			...(await runSliced(
				batch,
				(left) => nativeWorkerLimit(Math.min(left, limit())),
				(slice, workers) =>
					runWorkspace(realpathSync(root), workspace, slice, Math.min(workers, limit()))
			))
		);
		if (context) context.groups.done++;
	};
	// Slow groups are small, so several run side by side until none is left.
	const slowGroups = async () => {
		if (!queue[0] || !slowBatch(queue[0])) return;
		const workers = await nativeWorkerLimit(Math.min(jobs.length, cap()));
		await Promise.all(
			slowLanes(workers).map(async (share) => {
				while (queue[0] && slowBatch(queue[0]))
					await runGroup(queue.shift()!, () => Math.min(share, cap()));
			})
		);
	};
	const local = async () => {
		await slowGroups();
		for (let batch = queue.shift(); batch; batch = queue.shift()) await runGroup(batch, cap);
	};
	if (peerPin && queue.length > 1) {
		const { shareNative } = await import('../checkUnitPeer');
		const [own, peer] = await Promise.allSettled([local(), shareNative(peerPin, queue)]);
		if (own.status === 'rejected') throw own.reason;
		if (peer.status === 'fulfilled') rows.push(...peer.value);
		else console.error(`Not shared, everything runs here: ${peer.reason.message}`);
	}
	await local();
	return rows;
}
