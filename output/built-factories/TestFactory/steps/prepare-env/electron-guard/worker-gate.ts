// TestFactory step prepare-env, part electron-guard: unit workers held to what free memory can carry.
import { preferredUnitWorkers as preferred } from '../../../../../../scripts/shared-checks/checkUnitWorkers';
import { workerCap } from './policy';

/** The queue's worker count, held to what free memory can carry outside a dedicated CI runner. */
export async function preferredUnitWorkers(
	...[resources, env, cap]: Parameters<typeof preferred>
): Promise<number> {
	const workers = await preferred(resources, env, cap);
	if (env.GITHUB_ACTIONS === 'true') return workers;
	const sample = await resources.snapshot();
	if (sample.status !== 'available') return workers;
	return Math.min(workers, workerCap(sample.memoryAvailableBytes, sample.memoryTotalBytes));
}
