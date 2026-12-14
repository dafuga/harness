// @harness-uid u_rz7t475k3y
import type {
	FactoryModelRung,
	FactoryOptimizationEntry,
	FactoryOptimizerRules
} from './FactoryOptimization.types';

/**
 * The next cheaper model setting to try for a step: the first ladder rung below its current one that
 * the ledger has not tried for this step. Undefined when the ladder is exhausted or the step is off it.
 * @pure
 */
export function nextFactoryRung(
	current: FactoryModelRung,
	stepId: string,
	ledger: FactoryOptimizationEntry[],
	rules: FactoryOptimizerRules
): FactoryModelRung | undefined {
	const index = rules.ladder.findIndex((rung) => sameRung(rung, current));
	if (index === -1) return undefined;
	const tried = ledger.filter((entry) => entry.stepId === stepId).map((entry) => entry.to);
	return rules.ladder.slice(index + 1).find((rung) => !tried.some((done) => sameRung(done, rung)));
}

function sameRung(a: FactoryModelRung, b: FactoryModelRung): boolean {
	return a.model === b.model && a.effort === b.effort;
}
