// @harness-uid u_kw7hf3onif
import type {
	FactoryStepFn as StepFn,
	FactoryModelScript,
	FactoryScriptedDeps
} from './factoryBuild.types';
import type { FactoryReplayInput, FactoryScriptedDepsOptions } from './factoryBuildDeps.types';
import { domainReadNames } from './domainFactoryInputs';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryActionCall } from './factoryActionShapes.types';
import { actionShapeReason, taskCalls } from './factoryActionShapes';
import { linkedOperationForPart } from './factoryActionShapesCatalog';
import { isAiPart, outsideActionFamilies } from './factoryBuildJudge';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

function scripted(script: FactoryModelScript | undefined, fallback: () => unknown) {
	if (script?.error) throw Object.assign(new Error(script.error), { code: script.error });
	if (script && 'reply' in script) return script.reply;
	return fallback();
}

/** Recording outside actions (`deps.git('commit', {...})`): nothing reaches the host while judging. */
function outsideActions(
	families: string[],
	record: FactoryScriptedDeps,
	scripts: Record<string, FactoryModelScript> = {}
) {
	const entries = families.map((family) => {
		const call = async (action: string, request: Record<string, unknown> = {}) => {
			const name = `${family}:${action}`;
			record.actionsCalled.push({ action: name, request });
			return scripted(scripts[name], () => ({ action: name, ok: true }));
		};
		return [family, call] as const;
	});
	return Object.fromEntries(entries);
}

/** The refusal for a finishing row whose outside action got no scripted reply, or whose request or reply the live adapter would not take or give. */
export function unscriptedActionReason(
	record: FactoryScriptedDeps,
	scripts: Record<string, FactoryModelScript> = {},
	operation?: string
): string | undefined {
	const missing = record.actionsCalled.find(({ action }) => !(action in scripts));
	if (!missing) return actionShapeReason(record.actionsCalled, scripts, operation);
	return `Called ${missing.action} with no scripted $actions reply in the row sample; script a realistic one.`;
}

/** Recording tools, outside actions and a scripted fake model standing in for structuredDesignCall during judging. */
export function scriptedFactoryDeps(options: FactoryScriptedDepsOptions) {
	const { fields, wording = 'Scripted reply.', failModel = false, model: script } = options;
	const record: FactoryScriptedDeps = {
		toolsCalled: [],
		toolInputs: {},
		modelCalls: 0,
		modelReplies: [],
		actionsCalled: []
	};
	const tools = new Proxy<Record<string, unknown>>(
		{},
		{
			get: (_target, name) => async (input: Record<string, unknown>) => {
				record.toolsCalled.push(String(name));
				record.toolInputs[String(name)] = input;
				return { tool: String(name), ok: true };
			}
		}
	);
	const model = async () => {
		record.modelCalls += 1;
		const reply = scripted(script, () => {
			if (failModel) throw new Error('scripted model failure');
			return Object.fromEntries(fields.map((field) => [field, wording]));
		});
		record.modelReplies.push(reply);
		return reply;
	};
	const actions = outsideActions(options.families ?? [], record, options.actions);
	const callFactory = async (request: Record<string, unknown> = {}) => {
		const target = typeof request.factory === 'string' ? request.factory : 'sub-factory';
		return { status: 'passed', factory: target, passed: true, ok: true };
	};
	return { deps: { ...actions, tools, model, callFactory }, record };
}

/** An AI-replay row's scenario and deps: the sample's $model reply stands in unless the row is about a model failure. */
export function replayDeps(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	replay: FactoryReplayInput,
	declaredOutsideActions?: string[]
) {
	const scenario =
		row.scenario === 'refused-action' || row.scenario === 'model-failure'
			? row.scenario
			: ('success' as const);
	const fields = row.expectedOutputFields?.length
		? row.expectedOutputFields
		: part.contract.outputs;
	const failModel = scenario === 'model-failure';
	const scripted = scriptedFactoryDeps({
		fields,
		wording: replay.wording,
		failModel,
		families: outsideActionFamilies(part, declaredOutsideActions),
		model: failModel ? undefined : replay.model,
		actions: replay.actions
	});
	return { scenario, ...scripted };
}

const taskSteps = new Map<string, string>([
	...domainReadNames.map((name): [string, string] => [
		name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(),
		name
	]),
	['read-tasks', 'ReadTasks'],
	['read-task-detail', 'ReadTaskDetail'],
	['control-task', 'ControlTask'],
	['open-task-chat', 'OpenTaskChat']
]);
export function taskCallReason(row: {
	step: string;
	inputs: Record<string, unknown>;
	calls: FactoryActionCall[];
	scripts?: Record<string, FactoryModelScript>;
	value: unknown;
}) {
	const operation = taskSteps.get(row.step);
	if (!operation) return undefined;
	const mode = operation.startsWith('Read') ? 'read' : 'write';
	const action = 'd1:' + mode;
	const call = row.calls[0];
	if (row.calls.length !== 1 || call.action !== action)
		return (
			'Call ' +
			action +
			' exactly once via the shared data module and script its reply in $actions.'
		);
	const expected = taskCalls[mode].safeParse({ ...row.inputs, operation });
	if (!expected.success || !isDeepStrictEqual(call.request, expected.data))
		return 'Use a valid ' + operation + ' request matching the row inputs exactly.';
	const script = row.scripts?.[action];
	if (!matchesReply(script, row.value)) return replyMismatchReason(action, script?.reply, row.value);
	return undefined;
}

function replyMismatchReason(action: string, want: unknown, got: unknown) {
	const keys = (v: unknown) =>
		v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().join(', ') : typeof v;
	return `Return the exact data module result, never construct a local receipt (returned [${keys(got)}] != $actions["${action}"].reply [${keys(want)}]; return reply directly and script $actions["${action}"].reply with exact output keys).`;
}

function matchesReply(script: FactoryModelScript | undefined, value: unknown) {
	return Boolean(script?.reply && !script.error && isDeepStrictEqual(value, script.reply));
}
export function prepareCodeJudge(
	part: FactoryPlannedPart,
	declared: string[] | undefined,
	sample: {
		input: Record<string, unknown>;
		script?: FactoryModelScript;
		actions?: Record<string, FactoryModelScript>;
	}
) {
	const families = outsideActionFamilies(part, declared);
	if (!isAiPart(part) && !families.length) return undefined;
	const { input, script, actions } = sample;
	const { deps, record } = scriptedFactoryDeps({
		fields: part.contract.outputs,
		families,
		model: script,
		actions
	});
	const copy = families.includes('d1') ? globalThis.structuredClone({ input, actions }) : undefined;
	const linkedOp = linkedOperationForPart(part);
	return {
		deps,
		reason: (value: unknown) =>
			unscriptedActionReason(record, actions, linkedOp) ??
			(copy &&
				taskCallReason({
					step: part.stepId,
					inputs: copy.input,
					calls: record.actionsCalled,
					scripts: copy.actions,
					value
				}))
	};
}

import { answerContractIssue } from './domainNeedsYouFactoryInputs';
export { answerContractIssue };
import { authOperationIssue } from './domainSettingsFactoryInputs';

async function firstPageIssue(name: string, key: string, fn: StepFn) {
	const cases = name === 'ReadScheduled' ? [{}, {source:'tracker'}, {source:'claude'}, {source:'all'}] : [{}];
	const issue = 'First page must work without cursor or limit. Pass only supplied inputs to d1 read and return its exact reply.';
	for (const input of cases) {
		const calls: unknown[] = [];
		const reply = { [key]: [], nextCursor: '123:next' };
		const d1 = async (action: string, request: unknown) => {
			calls.push({action, request});
			return globalThis.structuredClone(reply);
		};
		try {
			const value = await fn({...input}, {d1});
			if (!isDeepStrictEqual(calls, [{action:'read',request:{operation:name,...input}}]) || !isDeepStrictEqual(value,reply)) return issue;
		} catch { return issue; }
	}
	return undefined;
}

export function contractIssue(part: FactoryPlannedPart, fn: StepFn) {
	if (domainReadNames.includes(part.name) && part.contract.outputs.includes('nextCursor'))
		return firstPageIssue(part.name,part.contract.outputs[0],fn);
	if (part.stepId === 'submit-answer') return answerContractIssue(fn);
	if (!part.contract.outputs.includes('request')) return undefined;
	return authOperationIssue(part.name, fn);
}
