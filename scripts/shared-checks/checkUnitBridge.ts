import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { packAppShot } from '../../src/utils/development-tooling/appBuildWorker';
import { checkGit } from './checkGit';
import { socketPath } from './checkUnitBroker';
import { CheckoutBusy, lastingCheckout, unitStateHome } from './checkUnitCheckout';
import { poolCall } from './checkUnitClient';
import { unitJobs } from './checkUnitJobs';
import { portable } from './checkUnitPeer';
import { ensurePool } from './checkUnitPoolRun';
import { readSocketStatus } from './checkUnitPoolState';
import type { UnitJob } from './checkUnitProtocol.types';
import { runVitestFiles } from './checkUnitThread';

/** Serve the requested commit. Main's own pool stays as it is for base scores. */
export async function openBridge(root: string, head: string, requested = head) {
	if (requested === head) return bridge(root, head);
	const directory = join(unitStateHome(), 'land');
	const deadline = Date.now() + 90_000;
	while (Date.now() < deadline) {
		// Screenshots and native tests connect separately and share one checkout.
		const pool = await readSocketStatus(socketPath(directory));
		if (pool?.pin === requested && pool.ready > 0) return bridge(directory, requested);
		const checkout = await lastingCheckout(root, 'land', requested, { waitMs: 0 }).catch(
			(error: unknown) => {
				if (error instanceof CheckoutBusy) return undefined;
				throw error;
			}
		);
		if (!checkout) {
			await delay(250);
			continue;
		}
		try {
			await ensurePool(directory, requested, { trial: false, dev: true });
			return await bridge(directory, requested);
		} finally {
			checkout.release();
		}
	}
	throw new CheckoutBusy('land');
}

async function bridge(root: string, pin: string) {
	const pool = JSON.parse(await poolCall(root, pin, 'status'));
	if (pool.pin !== pin) throw Error('Pool commit mismatch');
	const allowed = new Map(unitJobs(root, undefined, true).map((j) => [j.id, j]));
	let running = false;
	console.log(JSON.stringify({ pin, native: true, slots: pool.slots, trial: pool.trial }));
	const input = createInterface({ input: process.stdin });
	input.on('line', (line) => {
		const request = JSON.parse(line);
		const appShot = typeof request?.review === 'string';
		const ids: string[] = appShot ? [request.review] : request;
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
				ids.map((id) => allowed.get(id)!)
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

async function nativeReply(root: string, pin: string, batch: UnitJob[]) {
	const clean = () =>
		checkGit(root, ['rev-parse', 'HEAD']) === pin && !checkGit(root, ['status', '--porcelain']);
	if (!clean() || !batch.every(portable)) throw Error('Invalid native request');
	const rows = await runVitestFiles(root, batch, () => 2);
	if (!clean()) throw Error('Peer checkout changed');
	return JSON.stringify(rows);
}
