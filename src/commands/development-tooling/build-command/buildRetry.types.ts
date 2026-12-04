// @harness-uid u_kw7hf3onif
import type { ModuleTaskWorkerService } from '../../../services/agents-providers/ModuleTaskWorkerService';

/** What one foreground worker run came back with. */
export type Worked = Awaited<ReturnType<ModuleTaskWorkerService['once']>>;

export interface WorkerOutcome {
	status: string;
	error?: string;
	checkpoint?: string;
	model?: string;
	costUsd: number;
	checkPassed: boolean;
	/** Judged coder turns the run spent; absent when a turn ran and was never judged. */
	turns?: number;
	/** Admission wait before the worker started, recorded separately from work time. */
	queuedMinutes?: number;
}
