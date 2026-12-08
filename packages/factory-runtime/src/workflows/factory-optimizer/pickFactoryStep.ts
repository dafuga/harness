import type { FactorySpec } from '../../validators/factory-spec/FactorySpec.types';
import type {
	FactoryOptimizationEntry,
	FactoryOptimizerRules,
	FactoryStepOptimizeState,
	FactoryStepPickResult
} from './FactoryOptimization.types';

/**
 * The one step a pass tries: the first AI step that needs optimization and still has a cheaper
 * ladder rung that neither the ledger nor LESSONS.md has tried for it.
 * @pure
 */
export function pickFactoryStep(
	input: {
		spec: FactorySpec;
		states: FactoryStepOptimizeState[];
		ledger: FactoryOptimizationEntry[];
		lessons: string;
	},
	rules: FactoryOptimizerRules
): FactoryStepPickResult {
	return { message: '' };
}
