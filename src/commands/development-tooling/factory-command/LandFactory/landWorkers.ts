import { minReserveMemoryMiB } from '../../../../../scripts/shared-checks/checkUnitWorkers';
import { workerCap } from '../../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import { preferredUnitWorkers } from '../../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/worker-gate';
import { mib } from '../../../../core/execution-runtimes/resourceTypes';
import type { ResourceQueueService } from '../../../../services/execution-runtimes/ResourceQueueService';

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
	const limited = !!env.HARNESS_SHARED_CHECK_MAX_WORKERS || !!env.HARNESS_RESOURCE_LEASE;
	if (limited || sample.status !== 'available' || sample.memoryPressure !== 'normal')
		return preferred;
	const spare = sample.memoryAvailableBytes - minReserveMemoryMiB * mib;
	const share = Math.min(Math.floor(sample.usableCores * 0.4), Math.floor(spare / (2048 * mib)));
	const guard =
		env.GITHUB_ACTIONS === 'true'
			? cap
			: workerCap(sample.memoryAvailableBytes, sample.memoryTotalBytes);
	return Math.max(preferred, Math.min(cap, share, guard));
}
