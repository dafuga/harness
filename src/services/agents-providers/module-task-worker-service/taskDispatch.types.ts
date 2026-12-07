// @harness-uid u_b4uzqkb2i6
import type { ProviderPreferenceReader } from '../../../adapters/agents-providers/TrackerProviderPreferenceAdapter';
import type { QuotaFallback } from './QuotaFallback';
import type { taskWorkspace } from './taskWorkspace';
import type {
	ModuleTaskInput,
	TaskExecution,
	TaskRunInput
} from '../../../repositories/agents-providers/ModuleTaskRepository.types';

export interface ModuleTaskWorkerOptions {
	allowTaskChecks?: boolean;
	/** Judged turns a declared check may take, repairs included; four unless set. */
	checkRounds?: number;
	/** Remove the detached task worktree after a successful review checkpoint is committed. */
	pruneWorktree?: boolean;
	/** Whether auto tasks must stay on Claude; defaults to the local Tracker's preference. */
	preference?: ProviderPreferenceReader;
	/** Called once the host resource governor admits the task run. */
	onAdmitted?: () => void;
	/** Called when the host resource governor holds the task in the queue with a reason. */
	onWaiting?: (reason: string) => void;
	/** How long the task may wait in the resource queue before admission fails. */
	waitTimeoutMs?: number;
	/**
	 * Who runs this worker's tasks in place of each task's own model, named by the caller. The
	 * attempt records it; the queued task keeps the model it was added with.
	 */
	coder?: Pick<ModuleTaskInput, 'model' | 'intelligence'>;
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

/** One provider turn of a checked task, and how many judged turns it may take. */
export interface CheckTurns {
	turn: (input: TaskRunInput) => Promise<TaskExecution>;
	allowed?: number;
}
