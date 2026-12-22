import { prepareCheckout } from './checkUnitPrepare';
import { nativeBatches } from './checkUnitBatches';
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
	await prepareCheckout(root);
	const queue = nativeBatches(jobs);
	const context = sweep.getStore();
	if (context) {
		context.groups.total += queue.length;
		context.files.total += jobs.length;
	}
	const rows: Receipt[] = [];
	const local = async () => {
		for (let batch = queue.shift(); batch; batch = queue.shift()) {
			const workspace = batch[0]!.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
			rows.push(
				...(await runSliced(
					batch,
					(left) => nativeWorkerLimit(Math.min(left, cap())),
					(slice, workers) =>
						runWorkspace(realpathSync(root), workspace, slice, Math.min(workers, cap()))
				))
			);
			if (context) context.groups.done++;
		}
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
