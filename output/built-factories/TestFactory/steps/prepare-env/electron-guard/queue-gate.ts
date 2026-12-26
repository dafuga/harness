// TestFactory step prepare-env, part electron-guard: the memory brake around the queue's admission rules.
import { resourcePolicy as admit } from '../../../../../../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';
import { limits } from './policy';

/** A brake holds back heavy jobs that have not started; running and small work carries on. */
export function resourcePolicy(...args: Parameters<typeof admit>): ReturnType<typeof admit> {
	const [jobs, sample, ...rest] = args;
	const braked = sample.heavyBrake;
	if (!braked) return admit(...args);
	const allowed = jobs.filter(
		(job) => job.state !== 'queued' || job.memoryMiB < limits.heavyJobMiB
	);
	const result = admit(allowed, sample, ...rest);
	return result.granted.length ? result : { ...result, reason: braked };
}
