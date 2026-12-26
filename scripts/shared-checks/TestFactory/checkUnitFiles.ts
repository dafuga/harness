import { prepareCheckout } from './checkUnitPrepare';
import { nativeBatches, slowBatch, slowLanes } from './checkUnitBatches';
import { sweep } from './checkUnitEvents';
import { runWorkspace } from './checkUnitWorkspace';
import { runSliced } from './checkUnitSlices';
import { realpathSync } from 'node:fs';
import type { UnitJob, Receipt } from '../checkUnitProtocol.types';
import { nativeWorkerLimit } from './checkUnitWorkerCount';

const workspaceOf = (batch: UnitJob[]) => batch[0]!.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';

// Leave room for another workspace without reserving more than its next batch can use.
function workerShare(
	queue: UnitJob[][],
	active: ReadonlyMap<string, unknown>,
	current: string,
	free: number
) {
	const next = queue.find(
		(group) => workspaceOf(group) !== current && !active.has(workspaceOf(group))
	);
	return free - Math.min(next?.length ?? 0, Math.floor(free / 2));
}

function orderedRows(jobs: UnitJob[], rows: Receipt[]) {
	// The bridge validates replies positionally, even when the second group finished first.
	const order = new Map(jobs.map((job, index) => [job.id, index]));
	return rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

// Ordinary batches can share the host, but never start two runners for one workspace.
async function runWorkspaces(
	queue: UnitJob[][],
	cap: () => number,
	run: (batch: UnitJob[], limit: () => number) => Promise<void>
) {
	const active = new Map<string, Promise<{ name: string; share: number } | { error: unknown }>>();
	let busy = 0;
	async function waitForSlot() {
		const done = await Promise.race(active.values());
		if ('error' in done) throw done.error;
		active.delete(done.name);
		busy -= done.share;
	}
	try {
		while (queue.length || active.size) {
			const index = queue.findIndex((batch) => !active.has(workspaceOf(batch)));
			if (index < 0 || (active.size && busy >= cap())) {
				await waitForSlot();
				continue;
			}
			const batch = queue[index]!;
			const name = workspaceOf(batch);
			if (!active.size && queue.every((group) => workspaceOf(group) === name)) {
				await run(queue.shift()!, cap);
				continue;
			}
			const workers = await nativeWorkerLimit(Math.min(cap(), busy + batch.length * 2));
			// The peer can take a batch while the host is being sampled.
			if (queue[index] !== batch) continue;
			const free = Math.min(cap(), workers) - busy;
			if (free < 1) {
				await waitForSlot();
				continue;
			}
			queue.splice(index, 1);
			const share = Math.min(batch.length, workerShare(queue, active, name, free));
			busy += share;
			const task = run(batch, () => Math.min(cap(), share));
			active.set(
				name,
				task.then(
					() => ({ name, share }),
					(error: unknown) => ({ error })
				)
			);
		}
	} finally {
		await Promise.allSettled(active.values());
	}
}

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
		const workspace = workspaceOf(batch);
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
		await runWorkspaces(queue, cap, runGroup);
	};
	if (peerPin && queue.length > 1) {
		const { shareNative } = await import('../checkUnitPeer');
		const [own, peer] = await Promise.allSettled([local(), shareNative(peerPin, queue)]);
		if (own.status === 'rejected') throw own.reason;
		if (peer.status === 'fulfilled') rows.push(...peer.value);
		else console.error(`Not shared, everything runs here: ${peer.reason.message}`);
	}
	await local();
	return orderedRows(jobs, rows);
}
