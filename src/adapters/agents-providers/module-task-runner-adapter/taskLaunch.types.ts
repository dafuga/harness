// @harness-uid u_rw64iex44n
import type {
	ResourceContext,
	ResourceRequest
} from '../../../core/execution-runtimes/resourceTypes';
import type { RunOptions } from '../../../services/execution-runtimes/ResourceQueueService.types';

/** CPU and memory admission of one launch: `resourceWork`, or a stand-in for it in a test. */
export type TaskAdmission = <T>(
	request: Partial<ResourceRequest>,
	action: (resources: ResourceContext) => Promise<T>,
	env?: Record<string, string | undefined>,
	options?: Omit<RunOptions, 'env'>
) => Promise<T>;

export interface TaskLaunchLimits {
	admit: TaskAdmission;
	/** How long one launch may wait for admission before it counts as stalled. */
	startWaitMs: number;
	/** Pause before a relaunch; the second relaunch waits twice as long. */
	backoffMs: number;
}
