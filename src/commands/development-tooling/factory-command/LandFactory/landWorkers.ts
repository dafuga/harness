import { minReserveMemoryMiB } from '../../../../../scripts/shared-checks/checkUnitWorkers';
import { workerCap } from '../../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import { mib } from '../../../../core/execution-runtimes/resourceTypes';
import type { ResourceQueueService } from '../../../../services/execution-runtimes/ResourceQueueService';

/** Cores a run of code tests leaves to the rest of the computer. */
const spareCores = 2;

/**
 * Vitest workers from cores and free memory (2 GiB each above the reserve). The load at the moment
 * of asking is not counted: it includes the group that just ended and once held a group to one
 * worker for half an hour. Memory pressure, a lease and an explicit cap still bound the count.
 */
export async function landingUnitWorkers(
	resources: Pick<ResourceQueueService, 'home' | 'snapshot'>,
	env: Record<string, string | undefined>,
	cap: number
): Promise<number> {
	const sample = await resources.snapshot();
	if (sample.status !== 'available' || sample.memoryPressure !== 'normal') return 1;
	const spare = sample.memoryAvailableBytes - minReserveMemoryMiB * mib;
	const shared = Number(env.HARNESS_SHARED_CHECK_MAX_WORKERS) || Infinity;
	const leased = env.HARNESS_RESOURCE_LEASE ? Number(env.HARNESS_RESOURCE_CPUS) || 1 : Infinity;
	const fits = Math.floor(spare / (2048 * mib));
	const guard =
		env.GITHUB_ACTIONS === 'true'
			? Infinity
			: workerCap(sample.memoryAvailableBytes, sample.memoryTotalBytes);
	return Math.max(1, Math.min(cap, shared, leased, sample.usableCores - spareCores, fits, guard));
}
