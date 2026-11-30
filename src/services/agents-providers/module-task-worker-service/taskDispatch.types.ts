// @harness-uid u_b4uzqkb2i6
import type { ProviderPreferenceReader } from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
import type { QuotaFallback } from './QuotaFallback';
import type { taskWorkspace } from './taskWorkspace';

export interface ModuleTaskWorkerOptions {
	allowTaskChecks?: boolean;
	/** Restrict the claim to the exact admitted task. */
	taskId?: string;
	/** Remove the detached task worktree after a successful review checkpoint is committed. */
	pruneWorktree?: boolean;
	/** Whether auto tasks must stay on Claude; defaults to the local Tracker's preference. */
	preference?: ProviderPreferenceReader;
}

/** Whatever a provider runner threw; only a structured quota rejection is acted on. */
export type ProviderRejection = Error | { quotaRejected?: boolean; quotaResetsAt?: number } | null;

export interface TaskDispatch {
	signal: AbortSignal;
	quota: QuotaFallback;
}

export interface CheckedTask {
	result: Awaited<ReturnType<typeof taskWorkspace>>;
	quota: QuotaFallback;
}
