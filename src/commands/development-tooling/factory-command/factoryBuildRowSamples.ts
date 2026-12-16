// @harness-uid u_kw7hf3onif
import type {
	FactoryJsonRecord,
	FactoryJsonValue,
	FactoryModelScript,
	FactoryRowSamples
} from './factoryBuild.types';
import type { FactoryJudgeRow } from './factoryPlan.types';
import { withSharedInputs } from './factorySharedInputs';

function sampleInput(names: string[]): Record<string, unknown> {
	return Object.fromEntries(names.map((name) => [name, `${name}-sample`]));
}

/** The build model's sample for the row when it wrote one; otherwise name placeholders. */
export function rowInput(row: FactoryJudgeRow, names: string[], samples?: FactoryRowSamples) {
	const written = samples?.[row.id];
	const sample = withSharedInputs(row, isRecord(written) ? written : sampleInput(names));
	if (!row.actionReplies || row.lane === 'failure' || row.scenario !== 'success') return sample;
	const scripts = isRecord(sample.$actions) ? sample.$actions : {};
	const defaults = Object.entries(row.actionReplies)
		.filter(([name]) => !Object.hasOwn(scripts, name))
		.map(([name, reply]) => [name, { reply }]);
	if (!defaults.length) return sample;
	return { ...sample, $actions: { ...Object.fromEntries(defaults), ...scripts } };
}

/** Split a row sample's reserved `$model` and `$actions` scripts (replies or error codes) from its inputs. */
export function splitScripts(sample: FactoryJsonRecord) {
	const { $model, $actions, ...input } = sample;
	return {
		input,
		script: isRecord($model) ? ($model as FactoryModelScript) : undefined,
		actions: isRecord($actions) ? ($actions as Record<string, FactoryModelScript>) : undefined
	};
}

/** The row's inputs with its `$model` and `$actions` scripts put back, as samples.json keeps them. */
export function keptSample(
	input: FactoryJsonRecord,
	model?: FactoryModelScript,
	actions?: Record<string, FactoryModelScript>
) {
	return {
		...input,
		...(model ? { $model: model } : {}),
		...(actions ? { $actions: actions } : {})
	};
}

export function isRecord(value: FactoryJsonValue): value is FactoryJsonRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
