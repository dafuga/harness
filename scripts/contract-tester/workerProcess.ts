// @harness-uid u_yj3kw735vq
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { WorkerRequest, WorkerExit } from './workerProcess.types';

export class WorkerTimeoutError extends Error {
	constructor(
		readonly ms: number,
		/** True when the deadline passed while the worker was still loading. */
		readonly loading = false
	) {
		super(`Node case worker timed out after ${ms}ms.`);
		this.name = 'TimeoutError';
	}
}

let bunPath: string | undefined;

/** The Bun executable: this process when it is Bun, otherwise the first `bun` on PATH. */
function bunExecutable(): string {
	if (process.versions.bun) return process.execPath;
	bunPath ??= (process.env.PATH ?? '')
		.split(delimiter)
		.map((directory) => join(directory, 'bun'))
		.find((candidate) => existsSync(candidate));
	if (!bunPath) throw new Error('Cannot find the bun executable on PATH.');
	return bunPath;
}

function workerEnv(directory?: string): Record<string, string> {
	return {
		PATH: '/usr/bin:/bin',
		TZ: 'UTC',
		LC_ALL: 'C',
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_NOSYSTEM: '1',
		...(directory ? { HARNESS_CONTRACT_TMPDIR: directory } : {})
	};
}

/**
 * Runs one tester worker in a child process with a hard deadline. A child still running at the
 * deadline is killed, so a synchronous endless loop in the module under test cannot hold the run.
 */
export function runWorkerProcess(request: WorkerRequest): Promise<WorkerExit> {
	return new Promise((resolve, reject) => {
		const child = spawn(
			bunExecutable(),
			['--no-env-file', request.entry, '--experimental', request.flag],
			{
				cwd: request.root,
				env: workerEnv(request.directory),
				stdio: ['pipe', 'pipe', request.keepStderr ? 'pipe' : 'ignore']
			}
		);
		let output = '';
		let errors = '';
		let timedOut = false;
		let loading = request.loading;
		const arm = (ms: number) =>
			setTimeout(() => {
				timedOut = true;
				child.kill('SIGKILL');
			}, ms);
		let timeout = arm(loading?.ms ?? request.timeoutMs);
		child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
			output += chunk;
			if (!loading || timedOut || !output.includes(loading.mark)) return;
			loading = undefined;
			clearTimeout(timeout);
			timeout = arm(request.timeoutMs);
		});
		child.stderr?.setEncoding('utf8').on('data', (chunk: string) => (errors += chunk));
		child.stdin?.on('error', () => undefined);
		child.on('error', (error) => {
			clearTimeout(timeout);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timeout);
			if (timedOut && loading) reject(new WorkerTimeoutError(loading.ms, true));
			else if (timedOut) reject(new WorkerTimeoutError(request.timeoutMs));
			else resolve({ code, output, errors });
		});
		child.stdin?.end(request.input);
	});
}
