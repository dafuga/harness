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
import {
	createPoolState,
	poolIdleTimeoutMs,
	registerActivePool,
	unregisterActivePool
} from './checkUnitPoolState';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { launchPoolRunner } from './checkUnitPoolRunner';
import type { Receipt } from './checkUnitProtocol.types';
import { unitJobs } from './checkUnitJobs';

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
			const { index, last, receipt, candidateResult } = (await req.json()) as {
				index: number;
				last?: boolean;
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
			if (last) {
				// The runner is starting a fresh round. Release idle lanes so none holds it up.
				for (const resume of [...wake]) resume();
				return new Response('');
			}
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

function poolTick(
	root: string,
	pool: Awaited<ReturnType<typeof dispatch>>,
	opts: {
		slots: number;
		supervised: boolean;
		vitest: ReturnType<typeof unitThread>;
		idleMs: () => number;
		idleLimit: number;
		stop: () => void;
	}
) {
	if (opts.supervised && pool.ready.size) {
		try {
			publish(
				root,
				Math.min(opts.slots, pool.capacity()),
				pool.busy.size + Number(pool.contracts > 0),
				opts.vitest.ready()
			);
		} catch {
			/* Monitoring must not stop tests. */
		}
		return;
	}
	if (!opts.supervised && !pool.waiting.size && !pool.contracts && opts.idleMs() >= opts.idleLimit)
		opts.stop();
}

export async function servePool(root: string, slots: number, trial: boolean, liveDev = false) {
	const socket = socketPath(root);
	if (existsSync(socket)) throw Error('Pool socket exists. Check the running pool first.');
	const supervised = process.env.HARNESS_SUPERVISED_POOL === '1';
	// A short-lived pool must not replace the warm pool other runs reuse.
	const shared = !supervised && process.env.HARNESS_UNIT_POOL_EPHEMERAL !== '1';
	if (shared) await registerActivePool({ pid: process.pid, socket, root, liveDev, trial });
	const units = unitJobs(root);
	const ids = new Set(units.filter((j) => !j.shot).map((j) => j.id));
	const shots = new Set(units.filter((j) => j.shot).map((j) => j.id));
	let thread = unitThread(root);
	const vitest: typeof thread = {
		run: (names) => thread.run(names),
		ready: () => thread.ready(),
		close: () => thread.close(),
		get pid() {
			return thread.pid;
		}
	};
	const freshThread = () => {
		thread.close();
		thread = unitThread(root);
	};
	const pool = await dispatch();
	const secret = '/' + randomUUID();
	const workers = browserChannel(pool, slots, secret);
	const managed = createPoolState(root, trial, liveDev, { freshThread });
	const api = localChannel(pool, { slots, trial, ids, shots, vitest, state: managed.state });
	api.listen(socket, () => chmodSync(socket, 0o600));
	try {
		const child = launchPoolRunner(root, slots, trial, workers.port + secret, liveDev);
		managed.onStop(child.stop);
		const idleLimit = poolIdleTimeoutMs();
		const tickOpts = {
			slots,
			supervised,
			vitest,
			idleMs: managed.idleMs,
			idleLimit,
			stop: child.stop
		};
		const heartbeat = setInterval(() => poolTick(root, pool, tickOpts), 10000);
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
		if (shared) unregisterActivePool(socket);
	}
}
