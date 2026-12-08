// @harness-uid u_tfvlniikos
import type { FactoryModelRung, FactoryStepMetrics } from './FactoryOptimization.types';
import type { FactoryRunSummary } from './FactoryRunSummary.types';

/**
 * A step's pass rate, average cost and average time over its latest `limit` runs, counting only runs
 * where it ran with `rung` (any setting when omitted).
 * @pure
 */
export function measureFactoryStep(
	runs: FactoryRunSummary[],
	stepId: string,
	rung: FactoryModelRung | undefined,
	limit: number
): FactoryStepMetrics {
	const results = runs
		.flatMap((run) => run.steps.filter((step) => step.stepId === stepId))
		.filter((step) => step.status !== 'skipped' && step.status !== 'cancelled')
		.filter((step) => !rung || (step.model === rung.model && step.effort === rung.effort))
		.slice(-limit);
	const count = results.length;
	if (count === 0) return { runs: 0, passRate: 0, avgCostUsd: 0, avgDurationMs: 0 };
	const sum = (pick: (value: (typeof results)[number]) => number) =>
		results.reduce((total, value) => total + pick(value), 0);
	return {
		runs: count,
		passRate: sum((step) => (step.status === 'passed' ? 1 : 0)) / count,
		avgCostUsd: sum((step) => step.costUsd) / count,
		avgDurationMs: sum((step) => step.durationMs) / count
	};
}
