import {
	processDescendants,
	signalProcesses
} from '../../src/utils/development-tooling/processDescendants';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { preferredUnitWorkers } from './checkUnitWorkers';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { signalGroup } from '../../src/utils/reports-media/groupTeardown';
import { closeCheckScratch, ensureDiskTmpEnvironment, openCheckScratch } from './checkScratchEnv';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { UnitJob, Receipt } from './checkUnitProtocol.types';

export function unitThread(root: string) {
	const process = spawn('node', ['scripts/shared-checks/checkUnitVitest.ts'], {
		cwd: root,
		env: ensureDiskTmpEnvironment(globalThis.process.env),
		stdio: ['pipe', 'pipe', 'inherit']
	});
	const output = createInterface({ input: process.stdout })[Symbol.asyncIterator]();
	async function read() {
		for (;;) {
			const row = await output.next();
			if (row.done) throw Error('Vitest worker exited');
			if (row.value.startsWith('{')) return JSON.parse(row.value);
		}
	}
	let ready = false;
	let next = read().then((value) => {
		if (!value.ready) throw Error('Vitest failed to start');
		ready = true;
	});
	void next.catch(() => (ready = false));
	const run = (ids: string[]) => {
		const request = next.then(async () => {
			process.stdin.write(JSON.stringify(ids) + '\n');
			const result = await read();
			return result.results as Receipt[];
		});
		next = request.then(
			() => {},
			() => {
				ready = false;
			}
		);
		return request;
	};
	return { run, ready: () => ready, close: () => process.stdin.end(), pid: process.pid };
}

interface Suite {
	name: string;
	status: string;
	startTime: number;
	endTime: number;
	assertionResults: { status: string; title: string }[];
}

function readResults(output: string, ok: boolean): Suite[] {
	try {
		const report = JSON.parse(readFileSync(output, 'utf8'));
		const suites: Suite[] = report.testResults;
		if (
			!Array.isArray(suites) ||
			report.numUnhandledErrors ||
			(!ok && !suites.some((s) => s.status === 'failed'))
		)
			return [];
		return suites;
	} catch {
		return [];
	}
}

export async function nativeWorkerLimit(
	fileCount: number,
	env: Record<string, string | undefined> = process.env,
	monitor?: Pick<ResourceQueueService, 'home' | 'snapshot'>
) {
	// Budget two GiB per native worker, including when nested in a managed command.
	const limit = (value: string | undefined, divisor = 1) =>
		value === undefined ? fileCount : Math.max(1, Math.floor(Number(value) / divisor) || 1);
	const cap = Math.min(
		fileCount,
		limit(env.HARNESS_RESOURCE_CPUS),
		limit(env.HARNESS_RESOURCE_UNIT_WORKERS),
		limit(env.HARNESS_RESOURCE_MEMORY_MIB, 2048)
	);
	return cap <= 1 ? 1 : await preferredUnitWorkers(monitor ?? new ResourceQueueService(), env, cap);
}
export async function nativeVitestArgs(...args: Parameters<typeof nativeWorkerLimit>) {
	const workers = await nativeWorkerLimit(...args);
	return ['--maxWorkers=' + workers, '--minWorkers=1'];
}

// On macOS the process group can contain shared services. Follow only this coordinator's children.
async function stopNative(child: import('node:child_process').ChildProcess, grouped: boolean) {
	if (grouped) signalGroup(child, 'SIGKILL');
	else if (process.platform === 'darwin' && child.pid) {
		const tree = processDescendants(child.pid);
		child.once('exit', tree.closed);
		await tree.look();
		child.kill('SIGKILL');
		await signalProcesses(await tree.survivors(), 'SIGKILL');
		return;
	}
	child.kill('SIGKILL');
}

export function runNativeBatch(cwd: string, args: string[], timeoutMs: number, env = process.env) {
	return new Promise<'timeout' | 'failed' | 'passed'>((resolve) => {
		const grouped = process.platform === 'linux';
		const child = spawn('node', args, { cwd, env, detached: grouped, stdio: 'ignore' });
		let cleanup: Promise<void> | undefined;
		const timer = setTimeout(() => {
			cleanup = stopNative(child, grouped);
		}, timeoutMs);
		child.once('error', () => {
			clearTimeout(timer);
			resolve('failed');
		});
		child.once('exit', (code) => {
			clearTimeout(timer);
			if (cleanup)
				void cleanup.then(
					() => resolve('timeout'),
					() => resolve('failed')
				);
			else resolve(code === 0 ? 'passed' : 'failed');
		});
	});
}

async function runWorkspace(
	root: string,
	workspace: string,
	jobs: UnitJob[],
	cap: number
): Promise<Receipt[]> {
	const env: Record<string, string | undefined> = { ...process.env };
	const dir = openCheckScratch(env);
	const output = join(dir, 'results.json');
	try {
		const files = jobs.map((job) => join(root, job.testFile!));
		const args = [
			join(root, 'node_modules/vitest/vitest.mjs'),
			'run',
			...(await nativeVitestArgs(Math.min(files.length, cap))),
			'--no-cache',
			'--reporter=json',
			'--outputFile=' + output,
			...files
		];
		const outcome = await runNativeBatch(join(root, workspace), args, 600000, env);
		if (outcome === 'timeout')
			return jobs.map(({ id }) => ({
				id,
				elapsedMs: 0,
				error: 'Vitest workspace timed out after 600s: ' + (workspace || 'root')
			}));
		const suites = new Map(readResults(output, outcome === 'passed').map((s) => [s.name, s]));
		return jobs.map((job, i) => {
			const suite = suites.get(files[i]!);
			const failed = suite?.assertionResults.find((a) => a.status === 'failed');
			const passed =
				suite?.status === 'passed' &&
				!failed &&
				suite.assertionResults.some((a) => a.status === 'passed');
			return {
				id: job.id,
				elapsedMs: suite ? Math.max(0, suite.endTime - suite.startTime) : 0,
				error: passed ? undefined : 'Vitest failed: ' + (failed?.title ?? job.testFile)
			};
		});
	} finally {
		closeCheckScratch(dir);
	}
}

// Keep each workspace's Vitest config and bound memory independently of browser workers.
export function nativeBatches(jobs: UnitJob[]) {
	const groups = new Map<string, UnitJob[]>();
	for (const job of jobs) {
		const workspace = job.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
		const batch = groups.get(workspace) ?? [];
		batch.push(job);
		groups.set(workspace, batch);
	}
	return [...groups.values()].flatMap((group) => {
		const batches: UnitJob[][] = [];
		for (let i = 0; i < group.length; i += 64) batches.push(group.slice(i, i + 64));
		return batches;
	});
}

export async function runVitestFiles(
	root: string,
	jobs: UnitJob[],
	cap = () => Infinity,
	peerPin?: string
) {
	const queue = nativeBatches(jobs);
	const rows: Receipt[] = [];
	const local = async () => {
		for (let batch = queue.shift(); batch; batch = queue.shift()) {
			const workspace = batch[0]!.testFile!.match(/^packages\/[^/]+/)?.[0] ?? '';
			rows.push(...(await runWorkspace(realpathSync(root), workspace, batch, cap())));
		}
	};
	if (peerPin && queue.length > 1) {
		const { shareNative } = await import('./checkUnitPeer');
		const [own, peer] = await Promise.allSettled([local(), shareNative(peerPin, queue)]);
		if (own.status === 'rejected') throw own.reason;
		if (peer.status === 'fulfilled') rows.push(...peer.value);
	}
	await local();
	return rows;
}
