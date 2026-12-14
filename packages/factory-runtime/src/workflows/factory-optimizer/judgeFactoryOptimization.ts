// @harness-uid u_wg2qx7ormv
import type {
	FactoryOptimizationVerdict,
	FactoryOptimizerRules,
	FactoryStepMetrics
} from './FactoryOptimization.types';

/**
 * Keep a trial only when it ran every trial, passed every judge row each time, did not lower the pass
 * rate, and cut average cost or time by at least the rules' minimum saving.
 * @pure
 */
export function judgeFactoryOptimization(
	before: FactoryStepMetrics,
	after: FactoryStepMetrics,
	rules: FactoryOptimizerRules
): FactoryOptimizationVerdict {
	if (after.runs < rules.trialRuns)
		return { keep: false, reason: `only ${after.runs} of ${rules.trialRuns} trial runs finished` };
	if (after.passRate < 1 || after.passRate < before.passRate)
		return {
			keep: false,
			reason: `judge rows failed: pass rate ${Math.round(after.passRate * 100)}%`
		};
	const costSaving = saving(before.avgCostUsd, after.avgCostUsd);
	const timeSaving = saving(before.avgDurationMs, after.avgDurationMs);
	const summary = `cost ${percent(-costSaving)}, time ${percent(-timeSaving)}`;
	if (Math.max(costSaving, timeSaving) + 1e-9 < rules.minSaving)
		return {
			keep: false,
			reason: `saving too small (${summary}; need ${percent(-rules.minSaving)})`
		};
	return { keep: true, reason: `all judge rows passed; ${summary}` };
}

function saving(before: number, after: number): number {
	return before > 0 ? (before - after) / before : 0;
}

function percent(value: number): string {
	const rounded = Math.round(value * 100);
	return `${rounded > 0 ? '+' : ''}${rounded}%`;
}
