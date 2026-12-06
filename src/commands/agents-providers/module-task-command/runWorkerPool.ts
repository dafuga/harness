// @harness-uid u_gop636dbcf
import { setTimeout } from 'node:timers/promises';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import type { WorkerPoolOptions } from '../ModuleTaskCommand.types';

const maxConcurrency = 64;
const defaultIdleWaitMs = 5000;

export function parseWorkerConcurrency(raw: string | undefined): number {
	if (raw === undefined) return 1;
	if (!/^\d+$/.test(raw))
		throw new ExpectedCliError(`Concurrency must be an integer between 1 and ${maxConcurrency}.`);
	const value = Number(raw);
	if (value < 1 || value > maxConcurrency)
		throw new ExpectedCliError(`Concurrency must be an integer between 1 and ${maxConcurrency}.`);
	return value;
}

export function workerSlotId(base: string, slot: number, concurrency: number): string {
	return concurrency === 1 ? base : `${base}-${slot}`;
}

export function shouldIdleWait(status: string): boolean {
	return status === 'idle' || status === 'blocked';
}

export async function runWorkerPool(options: WorkerPoolOptions): Promise<void> {
	const slots = Array.from({ length: options.concurrency }, (_, index) =>
		runSlot(options, workerSlotId(options.worker, index + 1, options.concurrency))
	);
	await Promise.all(slots);
}

async function runSlot(options: WorkerPoolOptions, workerId: string): Promise<void> {
	const idleWaitMs = options.idleWaitMs ?? defaultIdleWaitMs;
	do {
		const result = await options.runOnce(workerId, options.modules, options.signal);
		options.onResult(result);
		if (!options.watch || options.signal.aborted) break;
		if (shouldIdleWait(result.status))
			await setTimeout(idleWaitMs, undefined, { signal: options.signal }).catch(() => {});
	} while (!options.signal.aborted);
}
