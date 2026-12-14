// @harness-uid u_bhybt6vllm
import type {
	FactoryAiEffort,
	FactoryStepKind
} from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryRunStatus } from '../factory-line/FactoryLineRunner.types';

/** Whether a run used scripted fakes (no paid calls) or real providers. */
export type FactoryRunMode = 'mock' | 'live';

/** How one step ended in a run; `skipped` means the line stopped before it ran. */
export type FactoryStepRunStatus = 'passed' | 'failed' | 'cancelled' | 'skipped';

/** One step's measured result in one run, summed over its fan-out branches. */
export interface FactoryStepRunSummary {
	stepId: string;
	kind: FactoryStepKind;
	model?: string;
	effort?: FactoryAiEffort;
	status: FactoryStepRunStatus;
	branches: number;
	attempts: number;
	costUsd: number;
	durationMs: number;
}

/** One line of `runs.jsonl`: what a factory run cost and how each step did. */
export interface FactoryRunSummary {
	factory: string;
	runId: string;
	mode: FactoryRunMode;
	commit: string;
	recordedAt: string;
	status: FactoryRunStatus;
	spentUsd: number;
	steps: FactoryStepRunSummary[];
}

/** Facts about a run that the runner itself does not know. */
export interface FactoryRunSummaryMeta {
	mode: FactoryRunMode;
	commit: string;
	recordedAt: string;
}
