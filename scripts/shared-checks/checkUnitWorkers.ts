// @harness-uid u_sbz3zzk4fx
import {
	mib,
	type ResourceConfig,
	type ResourceSnapshot
} from '../../src/core/execution-runtimes/resourceTypes';
import type { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { memoryReserve } from '../../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';
import { resourceConfig } from '../../src/utils/execution-runtimes/resourceConfig';
import type { SharedCheck } from './sharedCheck.types';

export const minReserveCores = 4;
export const minReserveMemoryMiB = 8192;
export const unsafeShardCleanup = 76;
export { unitTestCommand } from '../run-checks';

export function isRootUnitCheck(check: SharedCheck): boolean {
	return check.id === 'test:unit' && check.command[3] === 'vitest';
}

export function isVitestBatchCheck(check: SharedCheck): boolean {
	return check.id.startsWith('batch:vitest:') && check.command[3] === 'vitest';
}

export function isPlaywrightBatchCheck(check: SharedCheck): boolean {
	return check.id.startsWith('batch:playwright:') && check.command[3] === 'playwright';
}

export function unitWorkerArguments(check: SharedCheck, workers: number): string[] {
	if (isPlaywrightBatchCheck(check)) return [...check.command, `--workers=${workers}`];
	return !isRootUnitCheck(check) && !isVitestBatchCheck(check)
		? check.command
		: [...check.command, `--maxWorkers=${workers}`, '--minWorkers=1'];
}

export function unitShard(check: SharedCheck, index: 1 | 2): SharedCheck {
	return { ...check, command: [...check.command, `--shard=${index}/2`] };
}

export async function preferredUnitWorkers(
	resources: Pick<ResourceQueueService, 'home' | 'snapshot'>,
	env: Record<string, string | undefined>,
	cap?: number
): Promise<number> {
	const bounds = [
		cap,
		env.HARNESS_RESOURCE_LEASE ? Number(env.HARNESS_RESOURCE_CPUS) || 1 : undefined,
		Number(env.HARNESS_SHARED_CHECK_MAX_WORKERS)
	].filter((value): value is number => value !== undefined && Number.isInteger(value) && value > 0);
	const ceiling = bounds.length ? Math.min(...bounds) : undefined;
	return unitWorkerBudget(
		await resources.snapshot(),
		resourceConfig(resources.home),
		ceiling,
		env.GITHUB_ACTIONS === 'true'
	);
}

/**
 * Unit tests of a landing keep a share of a larger computer while others are busy on it. The
 * sample also counts the load of the batch that just ended, so on its own it can drop to one.
 */
export async function landingUnitWorkers(
	resources: Pick<ResourceQueueService, 'home' | 'snapshot'>,
	env: Record<string, string | undefined>,
	cap: number
): Promise<number> {
	const sample = await resources.snapshot();
	const reading = { home: resources.home, snapshot: async () => sample };
	const preferred = await preferredUnitWorkers(reading, env, cap);
	const limited = env.HARNESS_SHARED_CHECK_MAX_WORKERS || env.HARNESS_RESOURCE_LEASE;
	if (limited || sample.status !== 'available' || sample.memoryPressure !== 'normal')
		return preferred;
	const spare = sample.memoryAvailableBytes - minReserveMemoryMiB * mib;
	const share = Math.min(Math.floor(sample.usableCores * 0.4), Math.floor(spare / (2048 * mib)));
	return Math.max(preferred, Math.min(cap, share));
}

export function unitWorkerBudget(
	sample: ResourceSnapshot,
	config: ResourceConfig,
	ceiling?: number,
	dedicated = false
): number {
	if (sample.status !== 'available' || sample.memoryPressure !== 'normal') return 1;
	const cpuReserve = dedicated
		? 0
		: Math.max((sample.usableCores * config.cpuReservePercent) / 100, minReserveCores);
	const memReserve = dedicated
		? 2048 * mib
		: Math.max(memoryReserve(sample, config), minReserveMemoryMiB * mib);
	const availableCpu = sample.cpuAvailableCores - cpuReserve;
	const availableMemory = sample.memoryAvailableBytes - memReserve;
	const cap = ceiling ?? Number.POSITIVE_INFINITY;
	const limit = Math.min(cap, availableCpu, availableMemory / (2048 * mib));
	return Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 1;
}
