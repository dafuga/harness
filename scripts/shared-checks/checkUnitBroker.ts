import {
	createCandidateQueue,
	settleCandidateResult,
	takeNextPoolWork,
	type CandidateRenderResult
} from './checkUnitCandidate';
import { localChannel } from './checkUnitBrokerLocal';
import { publish } from './checkUnitMetrics';
import { unitThread } from './checkUnitThread';
import { hostMemory } from '../../src/services/execution-runtimes/resource-queue-service/resource-monitor-service/host-resources-adapter/hostMemory';
import { contextLimit } from './checkUnitCapacity';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import type { Receipt } from './checkUnitProtocol.types';
import { unitJobs } from './checkUnitJobs';
import { checkGit } from './checkGit';

export const socketPath = (root: string) => resolve(root, 'packages/hub/.cache/unit-pool.sock');

async function dispatch() {
	const waiting = new Map<string, (r: Receipt) => void>();
	const queue: string[] = [];
	const busy = new Map<number, string>();
	const ready = new Set<number>();
	const wake = new Set<() => void>();

	let limit = 1;
	const sample = async () => {
		try {
			const m = await hostMemory();
			limit =
				m.memoryPressure === 'normal'
					? contextLimit(
							m.memoryAvailableBytes,
							m.memoryTotalBytes,
							undefined,
							process.env.GITHUB_ACTIONS === 'true'
						)
					: 1;
		} catch {
			limit = 1;
		}
	};
	await sample();
	const monitor = setInterval(sample, 5000);
	const candidates = createCandidateQueue();
	return {
		contracts: 0,
		waiting,
		queue,
		candidates,
		busy,
		ready,
		wake,
		monitor,
		capacity: () => limit
	};
}
function browserChannel(pool: Awaited<ReturnType<typeof dispatch>>, slots: number, secret: string) {
	const { waiting, queue, candidates, busy, ready, wake } = pool;
	return Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		idleTimeout: 60,
		async fetch(req) {
			if (new URL(req.url).pathname !== secret || req.method !== 'POST')
				return new Response(null, { status: 404 });
			const { index, receipt, candidateResult } = (await req.json()) as {
				index: number;
				receipt?: Receipt;
				candidateResult?: CandidateRenderResult;
			};
			if (settleCandidateResult(candidates, candidateResult)) busy.delete(index);
			if (receipt && busy.get(index) === receipt.id) {
				waiting.get(receipt.id)?.(receipt);
				waiting.delete(receipt.id);
				busy.delete(index);
			}
			ready.add(index);
			const hasWork = () => queue.length > 0 || candidates.pending.length > 0;
			if ((receipt || candidateResult) && hasWork()) wake.values().next().value?.();
			if (!hasWork() || busy.size >= pool.capacity())
				await new Promise<void>((done) => {
					const resume = () => {
						clearTimeout(timer);
						wake.delete(resume);
						done();
					};
					const timer = setTimeout(resume, 15000);
					wake.add(resume);
				});
			const body =
				busy.size < Math.min(slots, pool.capacity())
					? takeNextPoolWork(queue, candidates, busy, index)
					: '';
			return new Response(body);
		}
	});
}
export function launchPoolRunner(root: string, slots: number, trial: boolean, address: string) {
	// Playwright tears down its detached webServer on SIGINT. Signal the runner
	// directly so an intermediate package manager cannot exit ahead of teardown.
	const child = Bun.spawn(
		[
			'node',
			createRequire(resolve(root, 'packages/hub/package.json')).resolve('@playwright/test/cli'),
			'test',
			'--config',
			'playwright.units.config.ts',
			'--workers=1'
		],
		{
			cwd: resolve(root, 'packages/hub'),
			stdout: 'inherit',
			stderr: 'inherit',
			env: {
				...process.env,
				CI: '1',
				HARNESS_VERIFY: '1',
				HUB_TRIAL: trial ? '1' : '0',
				HUB_SLOTS: String(slots),
				HUB_UNIT_BROKER: 'http://127.0.0.1:' + address
			}
		}
	);
	let stopping = false;
	return {
		exited: child.exited,
		stop: () => {
			if (stopping) return;
			stopping = true;
			child.kill('SIGINT');
		}
	};
}
export async function servePool(root: string, slots: number, trial: boolean) {
	const socket = socketPath(root);
	if (existsSync(socket)) throw Error('Pool socket exists. Check the running pool first.');
	const pin = checkGit(root, ['rev-parse', 'HEAD']).trim();
	const units = unitJobs(root);
	const ids = new Set(units.filter((j) => !j.shot).map((j) => j.id));
	const vitest = unitThread(root);
	const shots = new Set(units.filter((j) => j.shot).map((j) => j.id));

	const pool = await dispatch();
	const secret = '/' + randomUUID();
	const workers = browserChannel(pool, slots, secret);
	const api = localChannel(pool, { pin, slots, trial, ids, shots, vitest });
	api.listen(socket, () => chmodSync(socket, 0o600));
	try {
		const child = launchPoolRunner(root, slots, trial, workers.port + secret);
		const report = () => {
			if (process.env.HARNESS_SUPERVISED_POOL === '1' && pool.ready.size)
				try {
					publish(
						root,
						Math.min(slots, pool.capacity()),
						pool.busy.size + Number(pool.contracts > 0),
						vitest.ready()
					);
				} catch {
					/* Monitoring must not stop tests. */
				}
		};
		const heartbeat = setInterval(report, 10000);
		child.exited.finally(() => clearInterval(heartbeat));
		process.once('SIGTERM', child.stop);
		process.once('SIGINT', child.stop);
		try {
			return await child.exited;
		} finally {
			process.off('SIGTERM', child.stop);
			process.off('SIGINT', child.stop);
		}
	} finally {
		vitest.close();
		clearInterval(pool.monitor);
		api.close();
		workers.stop(true);
		if (existsSync(socket)) unlinkSync(socket);
	}
}
