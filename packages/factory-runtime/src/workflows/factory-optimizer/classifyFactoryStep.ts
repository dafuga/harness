// @harness-uid u_cv5wgxei44
import type { FactoryStep } from '../../validators/factory-spec/FactorySpec.types';
import type {
	FactoryOptimizationEntry,
	FactoryOptimizerRules,
	FactoryStepOptimizeState
} from './FactoryOptimization.types';
import type { FactoryRunSummary } from './FactoryRunSummary.types';
import { measureFactoryStep } from './measureFactoryStep';
import { nextFactoryRung } from './nextFactoryRung';

/**
 * A step's optimizer status from its recorded runs and ledger: failing or still able to move down the
 * ladder after enough good runs needs optimization; a kept change or an exhausted ladder is optimized.
 * @pure
 */
export function classifyFactoryStep(
	step: FactoryStep,
	runs: FactoryRunSummary[],
	ledger: FactoryOptimizationEntry[],
	rules: FactoryOptimizerRules
): FactoryStepOptimizeState {
	const rung = step.kind === 'ai' ? { model: step.ai.model, effort: step.ai.effort } : undefined;
	const metrics = measureFactoryStep(runs, step.id, rung, rules.recentRuns);
	const base = { stepId: step.id, metrics };
	if (metrics.runs > 0 && metrics.passRate < 1) {
		const failed = Math.round(metrics.runs * (1 - metrics.passRate));
		return {
			...base,
			status: 'needs optimization',
			reason: `failing: ${failed} of ${metrics.runs} runs failed`
		};
	}
	if (!rung)
		return { ...base, status: 'not yet', reason: 'code step: no cheaper setting to try yet' };
	const next = nextFactoryRung(rung, step.id, ledger, rules);
	const kept = ledger.filter((entry) => entry.stepId === step.id && entry.decision === 'kept');
	if (!next) {
		const reason =
			kept.length > 0
				? `kept ${label(kept[kept.length - 1].to)}; ladder done`
				: `${label(rung)}: no cheaper rung left to try`;
		return { ...base, status: 'optimized', reason };
	}
	if (metrics.runs < rules.runsBeforeOptimizing)
		return {
			...base,
			status: 'not yet',
			reason: `${metrics.runs} of ${rules.runsBeforeOptimizing} good runs recorded`,
			next
		};
	return {
		...base,
		status: 'needs optimization',
		reason: `on ${label(rung)}; next try ${label(next)}`,
		next
	};
}

function label(rung: { model: string; effort: string }): string {
	return `${rung.model} ${rung.effort}`;
}
