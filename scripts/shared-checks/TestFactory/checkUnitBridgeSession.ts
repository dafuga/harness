import { createInterface } from 'node:readline';
import { packAppShot } from '../../../src/utils/development-tooling/appBuildWorker';
import { checkGit } from '../checkGit';
import { poolCall } from '../checkUnitClient';
import { unitJobs } from '../checkUnitJobs';
import { portable } from '../checkUnitPeer';
import type { UnitJob } from '../checkUnitProtocol.types';
import { runVitestFiles } from '../checkUnitThread';
import { sweep } from './checkUnitEvents';
import { sweepWorkers } from './checkUnitSweep';

export async function bridge(root: string, pin: string) {
	const pool = JSON.parse(await poolCall(root, pin, 'status'));
	if (pool.pin !== pin) throw Error('Pool commit mismatch');
	const allowed = new Map(unitJobs(root, undefined, true).map((j) => [j.id, j]));
	let running = false;
	console.log(
		JSON.stringify({ pin, native: true, sweep: true, slots: pool.slots, trial: pool.trial })
	);
	const input = createInterface({ input: process.stdin });
	input.on('line', (line) => {
		const request = JSON.parse(line);
		const appShot = typeof request?.review === 'string';
		const full = request?.sweep === true;
		const ids: string[] = appShot ? [request.review] : full ? request.ids : request;
		if (!Array.isArray(ids) || !ids.length || !ids.every((id) => allowed.has(id)))
			throw Error('Invalid unit');
		if (appShot && !allowed.get(ids[0]!)?.shot) throw Error('Expected screenshot');
		if (ids[0]?.startsWith('vitest:')) {
			if (running || pool.trial || ids.length > 64 || new Set(ids).size !== ids.length)
				throw Error('Invalid native batch');
			running = true;
			void nativeReply(
				root,
				pin,
				ids.map((id) => allowed.get(id)!),
				full
			)
				.then((body) => {
					running = false;
					process.stdout.write(body + '\n');
				})
				.catch(() => process.exit(1));
			return;
		}
		if (ids.some((id) => allowed.get(id)?.testFile)) throw Error('Mixed batch');
		const screenshot = /^(component|page)-/.test(ids[0]!);
		const query = screenshot ? poolCall(root, pin, ids[0]!) : poolCall(root, pin, 'contracts', ids);
		void query
			.then((body) => {
				if (appShot) process.stdout.write(packAppShot(body) + '\n');
				else console.log(screenshot ? '[' + body + ']' : body);
			})
			.catch(() => process.exit(1));
	});
	await new Promise<void>((done) => input.on('close', done));
	return 0;
}

async function nativeReply(root: string, pin: string, batch: UnitJob[], full: boolean) {
	const clean = () =>
		checkGit(root, ['rev-parse', 'HEAD']) === pin && !checkGit(root, ['status', '--porcelain']);
	if (!clean() || !batch.every(portable)) throw Error('Invalid native request');
	const none = { done: 0, total: 0 };
	const fixed = { workers: sweepWorkers(), quiet: true, groups: none, files: none, save: () => {} };
	const rows = full
		? await sweep.run(fixed, () => runVitestFiles(root, batch))
		: await runVitestFiles(root, batch, () => 2);
	if (!clean()) throw Error('Peer checkout changed');
	return JSON.stringify(rows);
}
