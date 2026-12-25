import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import { reportGroup, saveRows, sweep } from './checkUnitEvents';
import { portable, unitPeer } from '../checkUnitPeer';
import { slowBatch } from './checkUnitBatches';

const nativeRows = z.array(
	z.object({
		id: z.string(),
		elapsedMs: z.number().finite().nonnegative(),
		error: z.string().min(1).optional()
	})
);

/**
 * The next group the peer may run. It answers one request at a time, so a sweep hands it two
 * slow groups together and it runs them side by side.
 */
function takeGroups(queue: UnitJob[][], full: boolean) {
	const taken: UnitJob[][] = [];
	const take = (wanted: (batch: UnitJob[]) => boolean) => {
		const index = queue.findIndex((batch) => wanted(batch) && batch.every(portable));
		if (index >= 0) taken.push(...queue.splice(index, 1));
	};
	take(() => true);
	if (full && taken[0] && slowBatch(taken[0])) take(slowBatch);
	return taken;
}

export async function shareNative(pin: string, queue: UnitJob[][], peer = unitPeer()) {
	const { command, node } = peer;
	const child = spawn(command[0]!, [...command.slice(1), '--bridge', '--commit', pin], {
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const lines = createInterface({ input: child.stdout });
	const input = lines[Symbol.asyncIterator]();
	const stop = () => {
		lines.close();
		child.kill();
	};
	child.on('error', stop);
	child.stdin.on('error', stop);
	let timer = setTimeout(stop, 90000);
	const idle = setInterval(() => {
		if (!queue.length) stop();
	}, 200);
	const rows: Receipt[] = [];
	let active: UnitJob[][] = [];
	try {
		const hello = JSON.parse((await input.next()).value);
		clearInterval(idle);
		if (!hello.native || hello.pin !== pin || hello.trial !== false) return rows;
		clearTimeout(timer);
		for (;;) {
			const full = hello.sweep && sweep.getStore()?.workers;
			active = takeGroups(queue, !!full);
			if (!active.length) break;
			const ids = active.flat().map((j) => j.id);
			const startedAt = performance.now();
			timer = setTimeout(stop, 620000);
			child.stdin.write(JSON.stringify(full ? { ids, sweep: true } : ids) + '\n');
			const batch = nativeRows.parse(JSON.parse((await input.next()).value));
			clearTimeout(timer);
			if (batch.length !== ids.length || batch.some((r, i) => r.id !== ids[i])) break;
			const done = batch.map((r) => ({ ...r, host: node }));
			rows.push(...done);
			saveRows(done);
			reportGroup(done, { startedAt, workers: 'on ' + node });
			const context = sweep.getStore();
			if (context) context.groups.done += active.length;
			active = [];
		}
	} catch {
		// Retry only unacknowledged work locally if the peer exits or sends malformed data.
	} finally {
		clearInterval(idle);
		clearTimeout(timer);
		if (active.length) {
			console.error(`${node} dropped out; its groups run here`);
			queue.unshift(...active);
		}
		child.stdin.end();
		stop();
	}
	return rows;
}
