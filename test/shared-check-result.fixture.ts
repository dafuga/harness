import type { ChildProcessByStdio } from 'node:child_process';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { ResourceQueueRepository } from '../src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository';
import type { Measurement } from './shared-checks.test.types';

const cli = fileURLToPath(new URL('../scripts/shared-checks.ts', import.meta.url));
const resources = resolve(
	'src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository.ts'
);

export function initResourceQueue(resourcesHome: string): void {
	const queue = new ResourceQueueRepository(resourcesHome);
	queue.close();
}

export function checkClientSource(notes: string): string {
	return String.raw`
		import { appendFileSync } from 'node:fs';
		import { runSharedChecks } from ${JSON.stringify(cli)};
		import { ResourceQueueRepository } from ${JSON.stringify(resources)};
		const queue = new ResourceQueueRepository(process.env.HARNESS_RESOURCES_HOME);
		const refresh = () => queue.saveSnapshot({
			status: 'available', sampledAt: Date.now(), logicalCores: 8, usableCores: 8,
			cpuUsedPercent: 0, cpuAvailableCores: 8, memoryTotalBytes: 16 * 2 ** 30,
			memoryAvailableBytes: 16 * 2 ** 30, memoryPressure: 'normal'
		});
		refresh();
		const timer = setInterval(refresh, 500);
		try {
			process.exitCode = await runSharedChecks({
				home: process.env.HARNESS_PROOF_CHECK_QUEUE,
				note: async (item, text) => appendFileSync(${JSON.stringify(notes)}, 'note ' + item + ' ' + text + '\n')
			});
		} finally {
			clearInterval(timer);
			queue.close();
		}
	`;
}

export function readCheckResult(
	child: ChildProcessByStdio<null, Readable, Readable>,
	started: number
): Promise<Measurement> {
	return new Promise((resolve, reject) => {
		let stdout = '',
			stderr = '';
		const timeout = setTimeout(() => child.kill('SIGTERM'), 55_000);
		child.stdout.on('data', (chunk) => {
			stdout += String(chunk);
		});
		child.stderr.on('data', (chunk) => {
			stderr += String(chunk);
		});
		child.on('error', (error) => {
			clearTimeout(timeout);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timeout);
			try {
				resolve({
					code,
					result: JSON.parse(stdout),
					wallMs: Math.round(performance.now() - started)
				});
			} catch {
				reject(new Error(`Check command exited ${code}: ${stderr}\n${stdout}`));
			}
		});
	});
}
