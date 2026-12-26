import {
	processDescendants,
	signalProcesses
} from '../../src/utils/development-tooling/processDescendants';
import { signalGroup } from '../../src/utils/reports-media/groupTeardown';
import { ensureDiskTmpEnvironment } from './TestFactory/checkScratchEnv';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Receipt } from './checkUnitProtocol.types';
export { runVitestFiles } from './TestFactory/checkUnitFiles';
export { nativeVitestArgs, nativeWorkerLimit } from './TestFactory/checkUnitWorkerCount';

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
	env: Record<string, string | undefined> = {}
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
