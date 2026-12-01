// @harness-uid u_b4uzqkb2i6
import type { ProviderPreferenceReader } from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
import type { ModuleCompletionWorkspacePool } from '../completion-hooks/ModuleCompletionWorkspacePool';
import type { QuotaFallback } from './QuotaFallback';
import type { DeclaredCoverage } from '../completion-hooks/moduleCompletionMeasurement.types';
import type {
	TaskRunInput,
	TaskExecution,
	ModuleTask,
	TaskRunner
} from '../../../repositories/agents-providers/ModuleTaskRepository.types';
import type { taskWorkspace } from './taskWorkspace';

export interface ModuleTaskWorkerOptions {
	allowTaskChecks?: boolean;
	/** Compact Haiku workers can repair from the pinned contract without a saved session. */
	freshHaikuCheckRepair?: boolean;
	freshSonnetCheckRepair?: boolean;
	contractCheckFailure?: (output: string) => string | undefined;
	/** Restrict the claim to the exact admitted task. */
	taskId?: string;
	completionWorkspaces?: ModuleCompletionWorkspacePool;
	deferAnalytics?: boolean;
	reuseDeclaredCoverage?: boolean;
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

export interface TaskCheckOptions {
	turn(input: TaskRunInput): Promise<TaskExecution>;
	coverage?: DeclaredCoverage;
	freshHaikuCheckRepair?: boolean;
	freshSonnetCheckRepair?: boolean;
	contractCheckFailure?: (output: string) => string | undefined;
}

export interface CheckedModuleInput extends TaskCheckOptions {
	root: string;
	task: ModuleTask;
	input: TaskRunInput;
	result: Awaited<ReturnType<typeof taskWorkspace>>;
	options: ModuleTaskWorkerOptions;
	runner: TaskRunner;
}
