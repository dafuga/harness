import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { shareQueue } from './checkUnitPeer';
import { request } from 'node:http';
import { socketPath } from './checkUnitBroker';
import { readActivePoolRecord } from './checkUnitPoolState';
import type { Receipt, UnitJob } from './checkUnitProtocol.types';

export function resolvePoolSocket(root: string): string {
	const local = socketPath(root);
	if (existsSync(local)) return local;
	const active = readActivePoolRecord()?.socket;
	if (active && existsSync(active)) return active;
	return socketPath(join(homedir(), '.local/state/harness/test-units/main'));
}

export function poolCall(root: string, pin: string, id: string, ids?: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		const req = request(
			{
				socketPath: resolvePoolSocket(root),
				path: '/' + id,
				method: ids ? 'POST' : 'GET',
				headers: { 'x-commit': pin }
			},
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => {
					body += chunk;
				});
				res.on('end', () => (res.statusCode === 200 ? resolve(body) : reject(Error(body))));
			}
		);
		req.setTimeout(120000, () => req.destroy(Error('Test pool timeout')));
		req.on('error', reject);
		req.end(ids ? JSON.stringify(ids) : undefined);
	});
}

export async function runJobs(
	root: string,
	pin: string,
	jobs: UnitJob[],
	share = false,
	contexts = Infinity
) {
	const pool = JSON.parse(await poolCall(root, pin, 'status'));
	if (pool.pin !== pin) throw Error('Pool revision does not match HEAD');
	const receipts: Receipt[] = [];
	const ids = jobs.filter((j) => !j.shot).map((j) => j.id);
	const pending = jobs.filter((j) => j.shot);
	async function pull() {
		for (let job = pending.shift(); job; job = pending.shift()) {
			const row = JSON.parse(await poolCall(root, pin, job.id));
			if (row.id !== job.id) throw Error('Mismatched queued result');
			receipts.push(row);
		}
	}
	async function contracts() {
		const batch = ids.splice(0, share ? Math.ceil((ids.length * 2) / 3) : ids.length);
		if (batch.length) receipts.push(...JSON.parse(await poolCall(root, pin, 'contracts', batch)));
	}
	const peer = share
		? shareQueue(pin, pool.trial, pending, ids, receipts).catch((e) =>
				console.error('Peer failed', e.message)
			)
		: undefined;
	await Promise.all([
		peer,
		contracts(),
		...Array.from({ length: Math.min(contexts, pool.slots, pending.length) }, pull)
	]);
	while (ids.length) await contracts();
	await pull();
	return receipts;
}
