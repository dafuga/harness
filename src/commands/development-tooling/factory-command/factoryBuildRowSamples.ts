// @harness-uid u_kw7hf3onif
import type {
	FactoryJudgeRowVerdict,
	FactoryRowOutcome as Outcome,
	FactoryJsonRecord,
	FactoryJsonValue,
	FactoryModelScript,
	FactoryRowSamples
} from './factoryBuild.types';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';
import { withSharedInputs } from './factorySharedInputs';

function sampleInput(names: string[]): Record<string, unknown> {
	return Object.fromEntries(names.map((name) => [name, `${name}-sample`]));
}

/** The build model's sample for the row when it wrote one; otherwise name placeholders. */
export function rowInput(row: FactoryJudgeRow, names: string[], samples?: FactoryRowSamples) {
	const written = row.input ?? samples?.[row.id];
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

/** A full set of named call outcomes distinguishes a negative result from a thrown error. */
export function callOutcome(part: FactoryPlannedPart, row: FactoryJudgeRow, value: unknown) {
	if (row.lane !== 'call') return undefined;
	const fields = part.contract.outputs;
	const calls = part.judgeRows.filter((r) => r.lane === 'call');
	if (fields.length < 2 || calls.length !== fields.length) return undefined;
	if (!calls.some((r) => r.scenario === 'failure') || !calls.some((r) => r.scenario === 'success'))
		return undefined;
	const named = fields.every((field) =>
		calls.some(
			(r) =>
				r.id === part.stepId + ':call-' + field &&
				r.expectedOutputFields?.length === 1 &&
				r.expectedOutputFields[0] === field
		)
	);
	if (!named) return undefined;
	return (
		isRecord(value) &&
		fields.every((field) => value[field] === (field === row.expectedOutputFields?.[0]))
	);
}

export function verdict(
	row: FactoryJudgeRow,
	passed: boolean,
	reason: string
): FactoryJudgeRowVerdict {
	return { rowId: row.id, lane: row.lane, passed, reason };
}

export function shapeVerdict(part: FactoryPlannedPart, row: FactoryJudgeRow, value: unknown) {
	if (!isRecord(value)) return verdict(row, false, 'Returned no output object.');
	const expected = row.expectedOutputFields ?? part.contract.outputs;
	const missing = expected.find((field) => !(field in value));
	if (missing) return verdict(row, false, `Missing output field: ${missing}`);
	const unknown = Object.keys(value).find((field) => !part.contract.outputs.includes(field));
	if (unknown) return verdict(row, false, `Unknown output field: ${unknown}`);
	return verdict(row, true, `Returned [${expected.join(', ')}] for ${row.scenario}.`);
}

export function failureVerdict(part: FactoryPlannedPart, row: FactoryJudgeRow, outcome: Outcome) {
	if (!outcome.error)
		return verdict(row, false, 'Accepted the row inputs without a declared error.');
	const declared = part.contract.errors;
	const raw = outcome.error.code;
	if (declared.length > 0 && (raw === undefined || raw === null || raw === '')) {
		const msg = `Threw an error with no code: ${outcome.error.message}. Set error.code to one of ${declared.join(', ')}.`;
		return verdict(row, false, msg);
	}
	const code = String(raw);
	if (declared.length > 0 && !declared.includes(code))
		return verdict(row, false, `Undeclared error code: ${code}`);
	return verdict(row, true, `Refused the row inputs with ${code}.`);
}
