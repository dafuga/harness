import { runNativeBatch } from './TestFactory/checkUnitNativeBatch';
export { runNativeBatch };
import {
	processDescendants,
	signalProcesses
} from '../../src/utils/development-tooling/processDescendants';
import { signalGroup } from '../../src/utils/reports-media/groupTeardown';

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Receipt } from './checkUnitProtocol.types';
export { runVitestFiles } from './TestFactory/checkUnitFiles';
export { nativeVitestArgs, nativeWorkerLimit } from './TestFactory/checkUnitWorkerCount';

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
