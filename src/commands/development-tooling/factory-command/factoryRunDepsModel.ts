import { createMockLadderCaller } from '../../../../packages/factory-runtime/src';
import type { FactoryModelScript } from './factoryBuild.types';
import type { FactoryStepDepsContext } from './factoryRun.types';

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

function allowsModelCall(step: FactoryStepDepsContext['step']): boolean {
	return (
		step.kind === 'ai' ||
		step.kind === 'call-factory' ||
		(step.outsideActions ?? []).some((a) => a.startsWith('model-call:'))
	);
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

export function modelCall(ctx: FactoryStepDepsContext) {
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

export function subFactoryCall(ctx: FactoryStepDepsContext) {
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
