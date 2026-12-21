// @harness-uid u_kw7hf3onif
import { factoryPlanPartsSheet } from './factoryPlanPartsSheet';
import { actionReplyReason, actionRequestReason } from './factoryActionShapes';
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryStepDepsContext } from './factoryRun.types';
import { modelCall, subFactoryCall } from './factoryRunDepsModel';

/** Every outside-action family a built step may name; only the step's declared `family:action` pairs answer. */
export const FACTORY_OUTSIDE_FAMILIES = ['fs', 'git', 'tracker', 'render'];

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function scripted(script: FactoryModelScript, name: string): Record<string, unknown> {
	if (script.error) throw coded(script.error, `scripted ${name} error`);
	return script.reply as Record<string, unknown>;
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

function declaredTools(ctx: FactoryStepDepsContext) {
	const names = (ctx.step.ai as { tools?: string[] } | undefined)?.tools ?? [];
	return Object.fromEntries(
		names.map((tool) => [
			tool,
			async (input: Record<string, unknown> = {}) => ({ ok: true, tool, ...input })
		])
	);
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
