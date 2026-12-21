import {
	activeAppReview,
	receiveAppShot
} from '../../src/utils/development-tooling/appBuildWorker';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { z } from 'zod';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';

// Local trusted command ending in "harness test units" on the other computer.
export function unitPeer(
	home = process.env.HARNESS_UNIT_PEER_HOME ?? join(homedir(), '.local/state/harness/test-units')
) {
	const path = join(home, 'unit-peer.json');
	return z
		.strictObject({
			node: z.string().regex(/^[a-z0-9-]+$/),
			command: z.array(z.string().min(1)).min(1)
		})
		.parse(JSON.parse(readFileSync(path, 'utf8')));
}

export async function shareQueue(
	pin: string,
	trial: boolean,
	queue: UnitJob[],
	contracts: string[],
	rows: Receipt[]
) {
	const { command, node } = unitPeer();
	const child = spawn(command[0]!, [...command.slice(1), '--bridge', '--commit', pin], {
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const lines = createInterface({ input: child.stdout });
	const iterator = lines[Symbol.asyncIterator]();
	const waiting = new Map<string, UnitJob>();
	// The other computer may need to check out and start this commit first.
	const timer = setTimeout(() => child.kill(), 90000);
	const idle = setInterval(() => {
		if (!queue.length && !contracts.length && !waiting.size) child.kill();
	}, 200);
	child.on('error', () => lines.close());
	child.stdin.on('error', () => lines.close());
	function submit() {
		const shot = queue.shift();
		if (!shot) return;
		waiting.set(shot.id, shot);
		const request = activeAppReview.getStore() ? { review: shot.id } : [shot.id];
		child.stdin.write(JSON.stringify(request) + '\n');
	}
	try {
		const hello = await iterator.next();
		if (hello.done) return;
		const remote = JSON.parse(hello.value);
		clearInterval(idle);
		if (remote.pin !== pin || remote.trial !== trial) return;
		clearTimeout(timer);
		child.stdout.setEncoding('utf8');
		child.stdout.on('data', () => timer.refresh());
		timer.refresh();
		for (let i = 0; i < Math.min(16, remote.slots); i++) submit();
		const batch = contracts.splice(0);
		if (batch.length) child.stdin.write(JSON.stringify(batch) + '\n');
		for (const id of batch) waiting.set(id, { id, files: [] });
		await collect(iterator, waiting, rows, node, submit);
	} finally {
		clearInterval(idle);
		clearTimeout(timer);
		child.stdin.end();
		child.kill();
		for (const job of waiting.values())
			if (job.shot) queue.push(job);
			else contracts.push(job.id);
	}
}

async function collect(
	iterator: AsyncIterator<string>,
	waiting: Map<string, UnitJob>,
	rows: Receipt[],
	node: string,
	submit: () => void
) {
	while (waiting.size) {
		const next = await iterator.next();
		if (next.done) break;
		for (const row of JSON.parse(next.value) as Receipt[]) {
			const job = waiting.get(row.id);
			if (!job || !Number.isFinite(row.elapsedMs)) throw Error('Invalid peer receipt');
			const receipt = receiveAppShot(row);
			waiting.delete(row.id);
			rows.push({ ...receipt, host: node });
			if (job.shot) submit();
		}
	}
}

export function portable(job: UnitJob) {
	return job.testFile && !job.testFile.startsWith('packages/desktop/');
}

const nativeRows = z.array(
	z.object({
		id: z.string(),
		elapsedMs: z.number().finite().nonnegative(),
		error: z.string().min(1).optional()
	})
);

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
	let active: UnitJob[] | undefined;
	try {
		const hello = JSON.parse((await input.next()).value);
		clearInterval(idle);
		if (!hello.native || hello.pin !== pin || hello.trial !== false) return rows;
		clearTimeout(timer);
		for (;;) {
			const index = queue.findIndex((b) => b.every(portable));
			if (index < 0) break;
			active = queue.splice(index, 1)[0]!;
			const ids = active.map((j) => j.id);
			timer = setTimeout(stop, 620000);
			child.stdin.write(JSON.stringify(ids) + '\n');
			const batch = nativeRows.parse(JSON.parse((await input.next()).value));
			clearTimeout(timer);
			if (batch.length !== ids.length || batch.some((r, i) => r.id !== ids[i])) break;
			rows.push(...batch.map((r) => ({ ...r, host: node })));
			active = undefined;
		}
	} catch {
		// Retry only unacknowledged work locally if the peer exits or sends malformed data.
	} finally {
		clearInterval(idle);
		clearTimeout(timer);
		if (active) queue.unshift(active);
		child.stdin.end();
		stop();
	}
	return rows;
}
