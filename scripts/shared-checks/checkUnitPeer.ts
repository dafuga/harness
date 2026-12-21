import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { releasePeer } from './checkReleaseShare';
import { sharedCheckHome } from './checkQueue';
import { poolCall } from './checkUnitClient';
import { unitJobs } from './checkUnitJobs';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';

export async function bridge(root: string, pin: string) {
	const pool = JSON.parse(await poolCall(root, pin, 'status'));
	if (pool.pin !== pin) throw Error('Pool commit mismatch');
	const allowed = new Set(unitJobs(root).map((j) => j.id));
	console.log(JSON.stringify({ pin, slots: pool.slots, trial: pool.trial }));
	const input = createInterface({ input: process.stdin });
	input.on('line', (line) => {
		const ids = JSON.parse(line) as string[];
		if (!Array.isArray(ids) || !ids.length || !ids.every((id) => allowed.has(id)))
			throw Error('Invalid unit');
		const screenshot = /^(component|page)-/.test(ids[0]!);
		const query = screenshot ? poolCall(root, pin, ids[0]!) : poolCall(root, pin, 'contracts', ids);
		void query
			.then((body) => console.log(screenshot ? '[' + body + ']' : body))
			.catch(() => process.exit(1));
	});
	await new Promise<void>((done) => input.on('close', done));
	return 0;
}

export async function shareQueue(
	pin: string,
	trial: boolean,
	queue: UnitJob[],
	contracts: string[],
	rows: Receipt[]
) {
	const { command, node } = releasePeer(process.env.HARNESS_UNIT_PEER_HOME ?? sharedCheckHome);
	const child = spawn(command[0]!, [...command.slice(1), '--units', '--bridge'], {
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const lines = createInterface({ input: child.stdout });
	const iterator = lines[Symbol.asyncIterator]();
	const waiting = new Map<string, UnitJob>();
	const timer = setTimeout(() => child.kill(), 10000);
	child.on('error', () => lines.close());
	child.stdin.on('error', () => lines.close());
	function submit() {
		const shot = queue.shift();
		if (!shot) return;
		waiting.set(shot.id, shot);
		child.stdin.write(JSON.stringify([shot.id]) + '\n');
	}
	try {
		const hello = await iterator.next();
		if (hello.done) return;
		const remote = JSON.parse(hello.value);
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
			waiting.delete(row.id);
			rows.push({ ...row, host: node });
			if (job.shot) submit();
		}
	}
}
