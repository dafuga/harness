import {
	createCandidateQueue,
	handleCandidateRequest,
	settleCandidateResult,
	takeNextPoolWork,
	type CandidateRenderResult
} from './checkUnitCandidate';
import { publish } from './checkUnitMetrics';
import { unitThread } from './checkUnitThread';
import { hostMemory } from '../../src/services/execution-runtimes/resource-queue-service/resource-monitor-service/host-resources-adapter/hostMemory';
import { contextLimit } from './checkUnitCapacity';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { chmodSync, existsSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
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
					? contextLimit(m.memoryAvailableBytes, m.memoryTotalBytes)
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
function localChannel(
	pool: Awaited<ReturnType<typeof dispatch>>,
	options: {
		slots: number;
		pin: string;
		trial: boolean;
		ids: Set<string>;
		shots: Set<string>;
		vitest: ReturnType<typeof unitThread>;
	}
) {
	const { waiting, queue, ready, wake } = pool;
	const { slots, pin, trial, ids, shots, vitest } = options;
	return createServer(async (request, response) => {
		const id = request.url?.slice(1) ?? '';
		if (id === 'status')
			return response.end(
				JSON.stringify({
					pin,
					slots,
					trial,
					unitReady: vitest.ready(),
					unitPid: vitest.pid,
					capacity: Math.min(slots, pool.capacity()),
					ready: ready.size,
					busy: waiting.size + pool.contracts
				})
			);
		if (id === 'contracts' && request.headers['x-commit'] === pin) {
			pool.contracts++;
			try {
				let body = '';
				for await (const chunk of request) {
					body += chunk;
					if (body.length > 100000) throw Error('Request too large');
				}
				const names = JSON.parse(body) as string[];
				if (!names.every((name) => ids.has(name))) throw Error('Unknown contract');
				return response.end(JSON.stringify(await vitest.run(names)));
			} catch {
				response.writeHead(500);
				return response.end('Vitest request failed');
			} finally {
				pool.contracts--;
			}
		}
		if (id === 'render-candidate' && request.method === 'POST') {
			return handleCandidateRequest(request, response, pool.candidates, () =>
				wake.values().next().value?.()
			);
		}
		if (!shots.has(id) || request.headers['x-commit'] !== pin || waiting.has(id)) {
			response.writeHead(409);
			return response.end('Unknown, stale or duplicate unit');
		}
		waiting.set(id, (result) => response.end(JSON.stringify(result)));
		queue.push(id);
		wake.values().next().value?.();
	});
}
function launch(root: string, slots: number, trial: boolean, address: string) {
	return Bun.spawn(
		[
			'bun',
			'x',
			'--no-install',
			'playwright',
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
		const child = launch(root, slots, trial, workers.port + secret);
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
		const stop = () => child.kill('SIGTERM');
		process.once('SIGTERM', stop);
		process.once('SIGINT', stop);
		return await child.exited;
	} finally {
		vitest.close();
		clearInterval(pool.monitor);
		api.close();
		workers.stop(true);
		if (existsSync(socket)) unlinkSync(socket);
	}
}
