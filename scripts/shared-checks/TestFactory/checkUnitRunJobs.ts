import { shareQueue } from '../checkUnitPeer';
import { saveRows } from './checkUnitEvents';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import { poolCall } from '../checkUnitClient';

const twice = <T>(request: () => Promise<T>) => request().catch(request);

/** A request that failed twice fails its own unit by name: never a pass, never the others. */
const failed = (id: string, error: Error): Receipt => ({
	id,
	error: 'Pool request failed twice: ' + error.message,
	elapsedMs: 0
});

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
			const row = await twice(async () => {
				const answer: Receipt = JSON.parse(await poolCall(root, pin, job.id));
				if (answer.id !== job.id) throw Error('Mismatched queued result');
				return answer;
			}).catch((error: Error) => failed(job.id, error));
			receipts.push(row);
			saveRows([row]);
		}
	}
	async function contracts() {
		const batch = ids.splice(0, share ? Math.ceil((ids.length * 2) / 3) : ids.length);
		if (!batch.length) return;
		const rows: Receipt[] = await twice(async () =>
			JSON.parse(await poolCall(root, pin, 'contracts', batch))
		).catch((error: Error) => batch.map((id) => failed(id, error)));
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
