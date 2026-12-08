import type {
	FactoryModelRung,
	FactoryStepMetrics
} from '../../../../packages/factory-runtime/src';
import type { FactoryPlannedPart } from '../factory-command/factoryPlan.types';
import type { FactoryTrialModelCaller, FactoryTrialResult } from './factoryOptimizePass.types';

/**
 * Part 3: run the step's own test rows `runs` times on the cheaper setting through the trial
 * model path; a failing row fails that trial. Refuses `live` in v1.
 */
export async function runFactoryTrials(input: {
	factory: string;
	part: FactoryPlannedPart;
	code: string;
	to: FactoryModelRung;
	caller: FactoryTrialModelCaller;
	runs: number;
	live?: boolean;
}): Promise<FactoryTrialResult[]> {
	return [];
}

/** The trials as metrics the keep/revert gate compares. */
export function trialMetrics(trials: FactoryTrialResult[]): FactoryStepMetrics {
	return { runs: 0, passRate: 0, avgCostUsd: 0, avgDurationMs: 0 };
}
