// @harness-uid u_kw7hf3onif
import { createMockLadderCaller } from '../../../../packages/factory-runtime/src';
import { actionReplyReason, actionRequestReason } from './factoryActionShapes';
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryStepDepsContext } from './factoryRun.types';

/** Every outside-action family a built step may name; only the step's declared `family:action` pairs answer. */
export const FACTORY_OUTSIDE_FAMILIES = ['fs', 'git', 'tracker', 'render'];

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function scripted(script: FactoryModelScript, name: string): Record<string, unknown> {
	if (script.error) throw coded(script.error, `scripted ${name} error`);
	return script.reply as Record<string, unknown>;
}

/** Placeholder reply for a mock model with no `$model` sample or fixture: one text per declared output. */
function placeholderReply(outputs: string[]): Record<string, unknown> {
	return Object.fromEntries(outputs.map((field) => [field, `${field} (MOCK)`]));
}

function outsideCall(ctx: FactoryStepDepsContext, family: string) {
	const declared = new Set(ctx.step.outsideActions ?? []);
	return async (action: string, request: Record<string, unknown> = {}) => {
		const name = `${family}:${action}`;
		if (!declared.has(name) && !declared.has(family)) {
			throw coded(
				'E_UNDECLARED_ACTION',
				`step ${ctx.step.id} did not declare outside action ${name} (declared: ${[...declared].join(', ') || 'none'})`
			);
		}
		ctx.tally.actions.push({ stepId: ctx.step.id, action: name, request, mock: ctx.mock });
		if (ctx.testActions?.has(name) || (!ctx.mock && !ctx.testActions))
			return ctx.outsideAdapter(family, action, request);
		const script = ctx.actions[name];
		if (!script) {
			throw coded(
				'E_UNSCRIPTED_ACTION',
				`step ${ctx.step.id} called ${name} in MOCK, but no success sample scripts its $actions reply`
			);
		}
		const bad = actionRequestReason({ action: name, request });
		if (bad) throw coded('E_BAD_ACTION_REQUEST', `step ${ctx.step.id}: ${bad}`);
		const reply = actionReplyReason(name, script);
		if (reply) throw coded('E_BAD_ACTION_REPLY', `step ${ctx.step.id}: ${reply}`);
		return scripted(script, name);
	};
}

function allowsModelCall(step: FactoryStepDepsContext['step']): boolean {
	return (
		step.kind === 'ai' ||
		step.kind === 'call-factory' ||
		(step.outsideActions ?? []).some((a) => a.startsWith('model-call:'))
	);
}

function modelCall(ctx: FactoryStepDepsContext) {
	return async (request: { prompt: string; facts: Record<string, unknown> }) => {
		if (!allowsModelCall(ctx.step)) {
			throw coded('E_UNDECLARED_ACTION', `step ${ctx.step.id} did not declare a model call`);
		}
		ctx.tally.modelCalls += 1;
		if (!ctx.mock) return ctx.paidModel(request);
		if (ctx.ladder && ctx.rung) {
			const mockRes = await createMockLadderCaller(ctx.ladder).call({
				rung: ctx.rung,
				rungIndex: ctx.rungIndex ?? 0,
				prompt: request.prompt
			});
			return mockRes.data;
		}
		if (ctx.model) return scripted(ctx.model, 'model');
		return placeholderReply(ctx.step.outputs ?? []);
	};
}

function declaredTools(ctx: FactoryStepDepsContext) {
	const names = (ctx.step.ai as { tools?: string[] } | undefined)?.tools ?? [];
	return Object.fromEntries(
		names.map((tool) => [
			tool,
			async (input: Record<string, unknown> = {}) => ({ ok: true, tool, ...input })
		])
	);
}

function subFactoryCall(ctx: FactoryStepDepsContext) {
	const spec = ctx.step.callFactory;
	return async (request: {
		factory?: string;
		flow?: string;
		modes?: Array<'mock' | 'live'>;
		budgetUsd?: number;
		inputs?: Record<string, unknown>;
	}) => {
		const factory = request.factory ?? spec?.factory;
		if (!factory)
			throw coded(
				'E_UNDECLARED_ACTION',
				`step ${ctx.step.id} did not declare a call-factory target`
			);
		if (!ctx.callFactory)
			throw coded('E_NO_SUB_FACTORY_CALLER', `step ${ctx.step.id} has no callFactory handler`);
		return ctx.callFactory({
			...spec,
			...request,
			factory,
			inputs: request.inputs ?? {}
		});
	};
}

/**
 * The deps a built step runs with: `deps.<family>(action, request)` for fs, git, tracker and render
 * (refusing undeclared actions), `deps.model`, `deps.callFactory` and declared `deps.tools`. In mock
 * every call is a recorded fake answered from the step's scripts (an unscripted outside action is refused);
 * nothing reaches the host or a paid model.
 */
export function factoryRunDeps(ctx: FactoryStepDepsContext): Record<string, unknown> {
	const families = new Set([
		...FACTORY_OUTSIDE_FAMILIES,
		...(ctx.step.outsideActions ?? []).map((a) => a.split(':')[0])
	]);
	families.delete('model-call');
	const actions = Object.fromEntries([...families].map((f) => [f, outsideCall(ctx, f)]));
	return {
		...actions,
		tools: declaredTools(ctx),
		model: modelCall(ctx),
		callFactory: subFactoryCall(ctx)
	};
}
