// @harness-uid u_zdygdkpm52
import type { FactoryAiEffort } from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryRunMode } from './FactoryRunSummary.types';

/** The model setting the optimizer changes on an AI step. */
export interface FactoryModelRung {
	model: string;
	effort: FactoryAiEffort;
}

/** A step's measured results over a set of runs with one model setting. */
export interface FactoryStepMetrics {
	runs: number;
	passRate: number;
	avgCostUsd: number;
	avgDurationMs: number;
}

/** Whether a trial may replace the current setting, and why. */
export interface FactoryOptimizationVerdict {
	keep: boolean;
	reason: string;
}

/** One line of `ledger.jsonl`: a tried change, its before/after metrics and whether it was kept. */
export interface FactoryOptimizationEntry {
	factory: string;
	stepId: string;
	from: FactoryModelRung;
	to: FactoryModelRung;
	before: FactoryStepMetrics;
	after: FactoryStepMetrics;
	decision: 'kept' | 'reverted';
	reason: string;
	mode: FactoryRunMode;
	commit: string;
	recordedAt: string;
}

export type FactoryStepOptimizeStatus = 'needs optimization' | 'optimized' | 'not yet';

/** A step's optimizer status with the reason shown to people. */
export interface FactoryStepOptimizeState {
	stepId: string;
	status: FactoryStepOptimizeStatus;
	reason: string;
	metrics: FactoryStepMetrics;
	next?: FactoryModelRung;
}

/** The values that decide statuses, the ladder and the keep/revert gate. */
export interface FactoryOptimizerRules {
	trialRuns: number;
	minSaving: number;
	runsBeforeOptimizing: number;
	recentRuns: number;
	ladder: FactoryModelRung[];
}

/** The step a pass tries next: its current setting, the cheaper one to try and why it was picked. */
export interface FactoryStepPick {
	stepId: string;
	from: FactoryModelRung;
	to: FactoryModelRung;
	reason: string;
}

/** What `pickFactoryStep` found: a step to try, or none with the message shown to people. */
export interface FactoryStepPickResult {
	pick?: FactoryStepPick;
	message: string;
}
