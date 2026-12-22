import {
	processDescendants,
	signalProcesses
} from '../../src/utils/development-tooling/processDescendants';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { realpathSync } from 'node:fs';
import { nativeBatches } from './TestFactory/checkUnitBatches';
import { landingUnitWorkers } from '../../src/commands/development-tooling/factory-command/LandFactory/landWorkers';
import { runWorkspace } from './TestFactory/checkUnitWorkspace';
import { signalGroup } from '../../src/utils/reports-media/groupTeardown';

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { UnitJob, Receipt } from './checkUnitProtocol.types';

export function unitThread(root: string) {
	const process = spawn('node', ['scripts/shared-checks/checkUnitVitest.ts'], {
		cwd: root,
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
	void next.catch(() => {
		ready = false;
	});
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
	return cap <= 1 ? 1 : await landingUnitWorkers(monitor ?? new ResourceQueueService(), env, cap);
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

export function runNativeBatch(
	cwd: string,
	args: string[],
	timeoutMs: number,
	env: Record<string, string> = {}
) {
	return new Promise<'timeout' | 'failed' | 'passed'>((resolve) => {
		const grouped = process.platform === 'linux';
		const child = spawn('node', args, {
			cwd,
			detached: grouped,
			stdio: 'ignore',
			env: { ...process.env, ...env }
		});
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
