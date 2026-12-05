// @harness-uid u_bya7wvvkm5
import type { z } from 'zod';
import type {
	taskUsageSchema,
	taskExecutionSchema,
	taskSessionMetricSchema,
	taskCostSchema
} from './module-task-repository/taskUsage';
export type TaskUsage = z.infer<typeof taskUsageSchema>;
export type TaskExecution = z.infer<typeof taskExecutionSchema>;
export type TaskApiCost = z.infer<typeof taskCostSchema>;
export type TaskSessionMetric = z.infer<typeof taskSessionMetricSchema>;
import type {
	featureSchema,
	taskInputSchema,
	queueSchema
} from './module-task-repository/taskSchemas';
export type TaskFeature = z.infer<typeof featureSchema>;
export type ModuleTaskInput = z.infer<typeof taskInputSchema>;
export type ModuleTaskQueue = z.infer<typeof queueSchema>;
export type ModuleTask = ModuleTaskQueue['tasks'][number];
export type TaskPlatform = NonNullable<ModuleTaskInput['platform']>;
export type TaskSelection = {
	provider: 'claude' | 'codex' | 'gemini';
	model: string;
	intelligence: string;
};
export interface TaskRunInput extends TaskSelection {
	cwd: string;
	prompt: string;
	/** Verified extracted frames for this unit; passed as native image inputs. */
	images?: string[];
	signal: AbortSignal;
	platform?: TaskPlatform;
	/** Present only when a worker will run a declared check and may resume this conversation. */
	session?: { resume?: string };
	supervision?: TaskSupervision;
	onRotation?: (checkpoint: string, session: TaskSessionMetric) => Promise<void>;
	/** Hears each launch wait for CPU and memory admission, start, or give up the wait. */
	onLaunch?: (event: TaskLaunchEvent) => void;
}
/** One step of a worker launch: `stalled` is a launch the queue did not admit in its start wait. */
export interface TaskLaunchEvent {
	state: 'waiting' | 'started' | 'stalled';
	/** 1 for the first launch of a turn, then one more for each relaunch. */
	launch: number;
	/** Time since the first launch was requested, backoff included. */
	waitedMs: number;
	/** What the queue said it waits for, once it has said so. */
	reason?: string;
}
export interface TaskSupervision {
	checkpoint: string;
	contextTokens: number;
	tracker: string;
	onSession: (session: TaskSessionMetric) => Promise<void>;
}
export interface TaskRunResult extends TaskSelection {
	text: string;
	reportedModel: string | null;
	usage?: TaskUsage;
	sessions?: TaskSessionMetric[];
}
export interface TaskRunner {
	run(input: TaskRunInput): Promise<TaskRunResult>;
}

export { TaskQueueContentionError } from './TaskQueueContentionError';
