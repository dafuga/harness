import { shareQueue } from '../checkUnitPeer';
import { saveRows } from './checkUnitEvents';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import { poolCall } from '../checkUnitClient';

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
			saveRows([row]);
		}
	}
	async function contracts() {
		const batch = ids.splice(0, share ? Math.ceil((ids.length * 2) / 3) : ids.length);
		if (!batch.length) return;
		const rows: Receipt[] = JSON.parse(await poolCall(root, pin, 'contracts', batch));
		receipts.push(...rows);
		saveRows(rows);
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
