import type {
	FactoryModelRung,
	FactoryOptimizationEntry,
	FactoryStepMetrics
} from '../../../src/workflows/factory-optimizer/FactoryOptimization.types';
import type {
	FactoryRunSummary,
	FactoryStepRunStatus
} from '../../../src/workflows/factory-optimizer/FactoryRunSummary.types';

export const sonnetHigh: FactoryModelRung = { model: 'claude-sonnet-5-5', effort: 'high' };
export const sonnetMedium: FactoryModelRung = { model: 'claude-sonnet-5-5', effort: 'medium' };
export const haikuMax: FactoryModelRung = { model: 'claude-haiku-5-5', effort: 'max' };
export const haikuMedium: FactoryModelRung = { model: 'claude-haiku-5-5', effort: 'medium' };

/** One recorded run where step `draft` ran with `rung` and ended with `status`. */
export function draftRun(
	rung: FactoryModelRung,
	status: FactoryStepRunStatus,
	costUsd = 0.1,
	durationMs = 1000
): FactoryRunSummary {
	return {
		factory: 'TestLine',
		runId: `run-${Math.random()}`,
		mode: 'mock',
		commit: 'abc',
		recordedAt: '2026-12-08T16:00:00.000Z',
		status: status === 'passed' ? 'passed' : 'failed',
		spentUsd: costUsd,
		steps: [
			{
				stepId: 'draft',
				kind: 'ai',
				...rung,
				status,
				branches: 1,
				attempts: 1,
				costUsd,
				durationMs
			}
		]
	};
}

export function metrics(
	passRate: number,
	avgCostUsd: number,
	avgDurationMs = 1000,
	runs = 3
): FactoryStepMetrics {
	return { runs, passRate, avgCostUsd, avgDurationMs };
}

/** A ledger line for step `draft` that tried `to`. */
export function tried(
	to: FactoryModelRung,
	decision: 'kept' | 'reverted',
	from = sonnetHigh
): FactoryOptimizationEntry {
	return {
		factory: 'TestLine',
		stepId: 'draft',
		from,
		to,
		before: metrics(1, 0.1),
		after: metrics(1, 0.05),
		decision,
		reason: 'test',
		mode: 'mock',
		commit: 'abc',
		recordedAt: '2026-12-08T16:00:00.000Z'
	};
}
