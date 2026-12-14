// @harness-uid u_sgpskoshvb
import type {
	FactoryParallelGroup,
	FactoryStep
} from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryBranchTask } from './factoryLineRun.types';
import type { FactoryBranchView, FactoryDataBag } from './FactoryLineRunner.types';

/**
 * The branches a step runs as. A step in a run-time group fans out over the array in its first
 * declared input (one branch per item); every other step is one branch keyed by its id.
 */
export function factoryBranchTasks(
	step: FactoryStep,
	group: FactoryParallelGroup | undefined,
	data: FactoryDataBag,
	upstream: FactoryBranchView[]
): FactoryBranchTask[] | string {
	const inputs = pickInputs(step.inputs, data);
	if (group?.fanOut !== 'runtime') return [{ key: step.id, inputs, branches: upstream }];
	const source = step.inputs[0];
	const items = source === undefined ? undefined : data[source];
	if (!Array.isArray(items)) {
		return `step "${step.id}" fans out at run time but its first input "${source ?? ''}" is not a list`;
	}
	return items.map((item, index) => ({
		key: `${step.id}#${index}`,
		index,
		item,
		inputs,
		branches: upstream
	}));
}

function pickInputs(names: string[], data: FactoryDataBag): FactoryDataBag {
	return Object.fromEntries(names.filter((name) => name in data).map((name) => [name, data[name]]));
}

/** Writes a finished step's declared outputs into the run data; a fan-out writes one list per output. */
export function mergeStepOutputs(
	step: FactoryStep,
	views: FactoryBranchView[],
	fannedOut: boolean,
	data: FactoryDataBag
): void {
	for (const name of step.outputs) {
		if (fannedOut) {
			data[name] = views.map((view) => view.output[name]);
			continue;
		}
		const view = views[0];
		if (view?.status === 'passed' && name in view.output) data[name] = view.output[name];
	}
}
