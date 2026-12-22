import { ResourceQueueService } from '../../../src/services/execution-runtimes/ResourceQueueService';
import { sweep } from './checkUnitEvents';
import { availableParallelism } from 'node:os';
import { landingUnitWorkers } from '../../../src/commands/development-tooling/factory-command/LandFactory/landWorkers';

export async function nativeWorkerLimit(
	fileCount: number,
	env: Record<string, string | undefined> = process.env,
	monitor?: Pick<ResourceQueueService, 'home' | 'snapshot'>
) {
	const asked = sweep.getStore()?.workers;
	if (asked) return askedWorkers(Math.min(asked, fileCount), env, monitor);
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

/** A sweep's own count: never above the cores, a lease's memory or two GiB free for each. */
async function askedWorkers(
	asked: number,
	env: Record<string, string | undefined>,
	monitor: Pick<ResourceQueueService, 'home' | 'snapshot'> = new ResourceQueueService()
) {
	const sample = await monitor.snapshot();
	if (sample.status !== 'available') return 1;
	const leased = env.HARNESS_RESOURCE_MEMORY_MIB;
	const free = Math.min(
		sample.memoryAvailableBytes,
		leased === undefined ? Infinity : Number(leased) * 1024 * 1024
	);
	const fits = Math.floor(free / (2048 * 1024 * 1024));
	return Math.max(1, Math.min(asked, sample.usableCores || availableParallelism(), fits));
}

export async function nativeVitestArgs(...args: Parameters<typeof nativeWorkerLimit>) {
	const workers = await nativeWorkerLimit(...args);
	return ['--maxWorkers=' + workers, '--minWorkers=1'];
}
