// @harness-uid u_kw7hf3onif
import type { FactoryModelScript, FactoryScriptedDeps } from './factoryBuild.types';
import type { FactoryReplayInput, FactoryScriptedDepsOptions } from './factoryBuildDeps.types';
import { domainReadNames } from './domainFactoryInputs';
import { isDeepStrictEqual } from 'node:util';
import type { FactoryActionCall } from './factoryActionShapes.types';
import { actionShapeReason, taskCalls } from './factoryActionShapes';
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
	scripts: Record<string, FactoryModelScript> = {}
): string | undefined {
	const missing = record.actionsCalled.find(({ action }) => !(action in scripts));
	if (!missing) return actionShapeReason(record.actionsCalled, scripts);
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
	if (!matchesReply(script, row.value))
		return 'Return the exact data module result, never construct a local receipt.';
	return undefined;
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
	return {
		deps,
		reason: (value: unknown) =>
			unscriptedActionReason(record, actions) ??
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

export async function answerContractIssue(
	fn: (input: Record<string, unknown>) => Promise<unknown>
) {
	const options = ['First', 'Second', 'Last'].map((label, i) => ({
		label,
		effect: 'Effect ' + i,
		recommended: i === 1
	}));
	const data = { itemId: 'item123', agentId: 'agent1', question: 'Which layout?' };
	const ask = { ...data, options };
	const answerId = '3c2b495a-63bb-4d47-8977-716753fa71d4';
	const body = { kind: 'answer', id: answerId, ...data };
	const invoke = (choice: Record<string, unknown>, confirm?: string) =>
		fn(globalThis.structuredClone({ ask: confirm ? { ...ask, confirm } : ask, answerId, choice }));
	const mismatch =
		'Expected exact signed-in tracker answerRequest with id, itemId, agentId, question and selected text.';
	const matches = (value: unknown, pick: Record<string, unknown>) =>
		isDeepStrictEqual(value, {
			answerRequest: { method: 'POST', path: '/api/hub-home/chat', body: { ...body, ...pick } }
		});
	try {
		for (const [index, row] of options.entries()) {
			const option = index + 1;
			if (!matches(await invoke({ option }), { option, text: row.label })) return mismatch;
		}
		if (!matches(await invoke({ text: '  custom  ' }), { text: 'custom' })) return mismatch;
		for (const confirm of ['deploy', 'money', 'secret']) {
			const choice = { option: 3, confirmed: true };
			if (!matches(await invoke(choice, confirm), { ...choice, text: options[2].label }))
				return mismatch;
			const accepted = await invoke({ option: 1 }, confirm).then(
				() => true,
				() => false
			);
			if (accepted) return 'Reject unconfirmed answers for ' + confirm;
		}
		if (
			await invoke({ option: 4 }).then(
				() => true,
				() => false
			)
		)
			return 'Reject out-of-range answer options.';
	} catch {
		return mismatch;
	}
	return undefined;
}
