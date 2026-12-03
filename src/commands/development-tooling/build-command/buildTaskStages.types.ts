// @harness-uid u_kw7hf3onif
import type { BuildPart, PublishedPlan, TaskBuildPorts, TaskBuildStage } from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

export type Save = (receipt: LiveReceipt) => Promise<void>;

export type Row = Omit<TaskBuildStage, 'minutes'>;

export type RecordRow = (part: BuildPart, row: Row, started: number) => Promise<boolean>;

export interface Run {
	receipt: LiveReceipt;
	plan: PublishedPlan;
	ports: TaskBuildPorts;
	record: RecordRow;
}
