// @harness-uid u_kw7hf3onif
import type {
	BuildPart,
	PublishedPlan,
	TaskBuild,
	TaskBuildPorts,
	TaskBuildStage
} from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

export type TaskBuildRow = Omit<TaskBuildStage, 'minutes'>;

/** Spend held for attempts in flight, so parallel parts cannot overrun the budget together. */
export interface BuildBudget {
	/** Whether one more attempt fits beside what is already spent. */
	affordable(): boolean;
	/** Hold one attempt's spend; waits while held spend may still come back, false once it cannot fit. */
	reserve(): Promise<boolean>;
	release(): void;
}

/** One `harness build` invocation over the receipt's parts. */
export interface TaskRun {
	receipt: LiveReceipt;
	build: TaskBuild;
	plan: PublishedPlan;
	ports: TaskBuildPorts;
	budget: BuildBudget;
	/** Set once a part was refused for budget: that part holds the one budget row. */
	stopped: boolean;
	save(): Promise<void>;
	record(part: BuildPart, row: TaskBuildRow, started: number): Promise<boolean>;
}

export type SaveReceipt = (receipt: LiveReceipt) => Promise<void>;

/** What one finished wave reports to the tracker. */
export interface WaveNote {
	item: string;
	label: string;
	limit: number;
	minutes: number;
	/** Each part of the wave with the stage rows this wave added to it, in receipt order. */
	parts: { part: BuildPart; rows: TaskBuildStage[] }[];
}
