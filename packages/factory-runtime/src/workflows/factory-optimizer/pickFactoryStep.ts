// @harness-uid u_eoxgczdjbx
import type { FactorySpec } from '../../validators/factory-spec/FactorySpec.types';
import { factoryChangeLabel } from './factoryChangeLabel';
import type {
	FactoryModelRung,
	FactoryOptimizationEntry,
	FactoryOptimizerRules,
	FactoryStepOptimizeState,
	FactoryStepPickResult
} from './FactoryOptimization.types';
import { nextFactoryRung } from './nextFactoryRung';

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
	const { spec, ledger, lessons } = input;
	for (const state of input.states) {
		if (state.status !== 'needs optimization') continue;
		const step = spec.steps.find((candidate) => candidate.id === state.stepId);
		if (step?.kind !== 'ai') continue;
		const from = { model: step.ai.model, effort: step.ai.effort };
		const lessonTried = (rung: FactoryModelRung) =>
			lessons.includes(factoryChangeLabel(spec.name, step.id, from, rung));
		const ladder = rules.ladder.filter((rung) => !lessonTried(rung));
		const to = nextFactoryRung(from, step.id, ledger, { ...rules, ladder });
		if (!to) continue;
		const label = factoryChangeLabel(spec.name, step.id, from, to);
		return {
			pick: { stepId: step.id, from, to, reason: state.reason },
			message: `Trying ${label}`
		};
	}
	return {
		message: `Nothing to optimize in ${spec.name}: no step needs optimization with an untried cheaper model.`
	};
}
