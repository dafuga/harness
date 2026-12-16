// @harness-uid u_kw7hf3onif
import { factoryPlanPartsSheet } from './factoryPlanPartsSheet';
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

function planWrite(step: string, request: Record<string, unknown>) {
	if (step !== 'save-plan' || request.encoding !== 'parts-sheet') return request;
	return { ...request, encoding: 'base64', content: factoryPlanPartsSheet(request.content) };
}

function outsideCall(ctx: FactoryStepDepsContext, family: string) {
	const declared = new Set(ctx.step.outsideActions ?? []);
	const call = async (action: string, request: Record<string, unknown> = {}) => {
		const name = `${family}:${action}`;
		if (!declared.has(name) && !declared.has(family)) {
			throw coded(
				'E_UNDECLARED_ACTION',
				`step ${ctx.step.id} did not declare outside action ${name} (declared: ${[...declared].join(', ') || 'none'})`
			);
		}
		if (name === 'filesystem.write-plan:write-plan') request = planWrite(ctx.step.id, request);
		ctx.tally.actions.push({ stepId: ctx.step.id, action: name, request, mock: ctx.mock });
		if (ctx.testActions?.has(name) || (!ctx.mock && !ctx.testActions))
			return ctx.outsideAdapter(family, action, request);
		return scriptedAction(ctx, name, request);
	};
	// A legacy writer would silently serialize the crop request as JSON under a PNG name.
	if (
		ctx.step.id === 'save-plan' &&
		family === 'filesystem.write-plan' &&
		(declared.has(family) || declared.has(family + ':write-plan'))
	) {
		return Object.assign(call, { supportsPartsSheet: true });
	}
	return call;
}

function scriptedAction(
	ctx: FactoryStepDepsContext,
	name: string,
	request: Record<string, unknown>
) {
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
	const selected =
		name === 'playwright.launch:launch' ? captureReply(script, request.width) : script;
	const result = scripted(selected, name);
	// TestFactory replays host actions even when the model runs live.
	if (
		name === 'tracker:read' &&
		ctx.step.id === 'resolve-tracker-item' &&
		typeof request.item === 'string' &&
		typeof result.content === 'string' &&
		result.content.startsWith('{{item}}:')
	) {
		return { ...result, content: request.item + result.content.slice('{{item}}'.length) };
	}
	return result;
}

/** Offline responsive fixtures bind a distinct PNG to each requested viewport. */
function captureReply(script: FactoryModelScript, width: unknown) {
	if (!('pngByWidth' in script) || script.error) return script;
	const images = script.pngByWidth;
	if (
		!images ||
		typeof images !== 'object' ||
		typeof width !== 'number' ||
		!Object.hasOwn(images, width)
	)
		throw coded('E_UNSCRIPTED_ACTION', 'No scripted PNG for this capture width');
	const png = (images as Record<number, unknown>)[width];
	if (typeof png !== 'string' || !png)
		throw coded('E_BAD_ACTION_REPLY', 'Invalid scripted capture');
	return { reply: { png, format: 'png' } };
}

function allowsModelCall(step: FactoryStepDepsContext['step']): boolean {
	return (
		step.kind === 'ai' ||
		step.kind === 'call-factory' ||
		(step.outsideActions ?? []).some((a) => a.startsWith('model-call:'))
	);
}

// Older UI builders ask the model to run TestFactory. Review the declared child receipts instead.
async function reviewRequest(
	ctx: FactoryStepDepsContext,
	request: { prompt: string; facts: Record<string, unknown> }
) {
	const { step } = ctx;
	const child = step.callFactory;
	if (
		step.kind !== 'call-factory' ||
		step.id !== 'run-test-factory' ||
		child?.factory !== 'TestFactory' ||
		!step.outputs?.includes('test-factory-result')
	)
		return request;
	const result = await subFactoryCall(ctx)({ inputs: request.facts });
	const modes = child.modes?.length ? child.modes : ['live'];
	const childChecks = checkedModes(result, modes);
	return {
		prompt:
			'Review the recorded TestFactory outcomes in childChecks for this build. Return test-factory-result with ok and passed booleans. Reject failures or inconsistent evidence. Do not execute tools.',
		facts: { 'landed-parts': request.facts['landed-parts'], childChecks }
	};
}

function checkedModes(result: Record<string, unknown>, modes: string[]) {
	const receipts = result.receipts as Record<string, { status?: string }> | undefined;
	const childChecks: Record<string, string> = {};
	for (const mode of modes) {
		const status = receipts?.[mode]?.status;
		if (result.factory !== 'TestFactory' || result.status !== 'passed' || status !== 'passed')
			throw coded('E_SUB_FACTORY_FAILED', 'Missing or failed TestFactory receipt for ' + mode);
		childChecks[mode] = status;
	}
	return childChecks;
}

function modelCall(ctx: FactoryStepDepsContext) {
	return async (request: { prompt: string; facts: Record<string, unknown> }) => {
		if (!allowsModelCall(ctx.step)) {
			throw coded('E_UNDECLARED_ACTION', `step ${ctx.step.id} did not declare a model call`);
		}
		const review = ctx.mock ? request : await reviewRequest(ctx, request);
		ctx.tally.modelCalls += 1;
		if (!ctx.mock) return ctx.paidModel(review);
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
