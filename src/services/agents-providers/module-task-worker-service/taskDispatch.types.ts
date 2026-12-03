// @harness-uid u_b4uzqkb2i6
import type { ProviderPreferenceReader } from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
import type { TaskRunInput } from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { QuotaFallback } from './QuotaFallback';
import type { taskWorkspace } from './taskWorkspace';

export interface ModuleTaskWorkerOptions {
	allowTaskChecks?: boolean;
	/** Remove the detached task worktree after a successful review checkpoint is committed. */
	pruneWorktree?: boolean;
	/** Whether auto tasks must stay on Claude; defaults to the local Tracker's preference. */
	preference?: ProviderPreferenceReader;
}

/** Whatever a provider runner threw; only a structured quota rejection is acted on. */
export type ProviderRejection = Error | { quotaRejected?: boolean; quotaResetsAt?: number } | null;

/** What the caller of one turn may hear from it: each launch waiting, starting or stalling. */
export type TaskLaunchHooks = Pick<TaskRunInput, 'onLaunch'>;

export interface TaskDispatch extends TaskLaunchHooks {
	signal: AbortSignal;
	quota: QuotaFallback;
}

export interface CheckedTask {
	result: Awaited<ReturnType<typeof taskWorkspace>>;
	quota: QuotaFallback;
}
