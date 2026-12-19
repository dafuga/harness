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

export const unsafeShardCleanup = 76;
export const unitTestCommand = [
	'bun',
	'x',
	'--no-install',
	'vitest',
	'run',
	'--exclude',
	'test/**/*.e2e.test.ts'
];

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
	cap = 4
): Promise<number> {
	const inherited = env.HARNESS_RESOURCE_LEASE ? Number(env.HARNESS_RESOURCE_CPUS) || 1 : 4;
	const configured = Number(env.HARNESS_SHARED_CHECK_MAX_WORKERS);
	const ceiling =
		Number.isInteger(configured) && configured > 0
			? Math.min(inherited, configured, cap)
			: Math.min(inherited, cap);
	return unitWorkerBudget(await resources.snapshot(), resourceConfig(resources.home), ceiling);
}

export function unitWorkerBudget(
	sample: ResourceSnapshot,
	config: ResourceConfig,
	ceiling: number
): number {
	if (sample.status !== 'available' || sample.memoryPressure !== 'normal') return 1;
	const availableCpu =
		sample.cpuAvailableCores - (sample.usableCores * config.cpuReservePercent) / 100;
	const availableMemory = sample.memoryAvailableBytes - memoryReserve(sample, config);
	const limit = Math.min(4, ceiling, availableCpu, availableMemory / (2048 * mib));
	return Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 1;
}
