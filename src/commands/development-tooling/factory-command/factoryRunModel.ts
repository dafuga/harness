// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord as Facts, FactoryJsonValue } from './factoryBuild.types';
import { z } from 'zod';
import { codeFileInput } from './factoryRunUiFiles';
import { designPrompt, propsPrompt } from './factoryRunCodeFacts';
import { stepFields as loadFields, modelShape, shapeHint } from './factoryRunLoad';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type * as Run from './factoryRun.types';
import { eyeInput, unboundEyeInput } from './factoryRunUiEye';
import { LUNA, modelError } from './factoryRunSubscription';
import type { FactoryPaidModelContext, FactorySubscriptionRequest } from './factoryRunModel.types';

export { liveModelCaller } from './factoryRunSubscription';

const DEFAULT_RESERVE_USD = 0.3;
/** A caller that refuses: the --mock run hands this to anything that would pay. */
export const mockPaidCallGuard: Run.FactoryRunModelCaller = async (request) => {
	throw modelError('E_PAID_CALL_IN_MOCK', `step ${request.stepId} tried a paid model call in MOCK`);
};

/** Run spend ledger: the CLI budget, else the plan's maxRunUsd. */
export function runLedger(spec: Run.FactoryRunSpec, budgetUsd?: number): FactorySpendLedger {
	const maxRunUsd = budgetUsd ?? spec.budget?.maxRunUsd ?? 5;
	return new FactorySpendLedger({ maxRunUsd, reserveBeforeCallUsd: DEFAULT_RESERVE_USD });
}

function stepReserve(ctx: FactoryPaidModelContext, step: Run.FactoryRunStepSpec) {
	return (
		step.ai?.spendCap?.perRunUsd ?? ctx.spec.budget?.reserveBeforeCallUsd ?? DEFAULT_RESERVE_USD
	);
}

function reserve(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung
): number {
	const base = stepReserve(ctx, step);
	const amount = Math.min(
		base,
		rung?.maxBudgetUsd ?? Infinity,
		ctx.testBudgetUsd === undefined ? Infinity : ctx.testBudgetUsd - ctx.ledger.spentUsd
	);
	try {
		if (amount <= 0) throw new Error('No test budget remains for a model call.');
		return ctx.ledger.reserve(amount);
	} catch (error) {
		throw modelError('E_BUDGET_CAP', error instanceof Error ? error.message : String(error));
	}
}

async function callModelOnce(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung: FactoryAiLadderRung | undefined,
	params: Omit<FactorySubscriptionRequest, 'stepId' | 'maxBudgetUsd'>
) {
	const held = reserve(ctx, step, rung);
	try {
		const res = await ctx.caller({ ...params, stepId: step.id, maxBudgetUsd: held });
		ctx.ledger.settle(held, res.costUsd);
		if (res.costUsd > 0) ctx.tally.paidCalls += 1;
		ctx.tally.costUsd += res.costUsd;
		return res.data;
	} catch (error) {
		ctx.ledger.release(held);
		throw error;
	}
}

// Diagnosis is text-only. Preserve the actual PNG in step outputs and receipts.
function diagnosisFact(key: string, value: unknown) {
	return key === 'resultSheetPng' && typeof value === 'string' && value.startsWith('iVBOR')
		? '[PNG omitted from diagnosis]'
		: value;
}

function planFacts(spec: Run.FactoryRunStepSpec, facts: Record<string, unknown>) {
	if (spec.id === 'infer-data') {
		return Object.fromEntries(
			Object.entries(facts).filter(
				([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === 'domelementinventory'
			)
		);
	}
	if (
		!spec.inputs?.length ||
		!['plan-sections', 'select-and-crop', 'review-crops', 'plan-change-fit'].includes(spec.id)
	)
		return facts;
	const keys = new Set(spec.inputs);
	if (spec.id === 'review-crops') keys.add('artboard captures');
	return Object.fromEntries(Object.entries(facts).filter(([key]) => keys.has(key)));
}

function modelFacts(ctx: FactoryPaidModelContext, spec: Run.FactoryRunStepSpec, facts: Facts) {
	const { name } = ctx.spec;
	if (name === 'UIBuildFactory' && spec.id === 'test-part-and-eye-review')
		return ctx.uiEyeFacts ? eyeInput(ctx.uiEyeFacts(facts)) : unboundEyeInput(facts);
	if (name === 'UIBuildFactory' && spec.id === 'code-part') {
		return codeFileInput(facts, ctx.uiCodeFacts);
	}
	if (name !== 'UIPlanFactory') {
		const diagnosis = name === 'TestFactory' && spec.id === 'diagnose-failures';
		const json = JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2);
		return { facts, images: undefined, json };
	}
	const images = new Map<string, number>();
	const json = JSON.stringify(planFacts(spec, facts), (key, value: unknown) => {
		if (typeof value !== 'string' || key !== 'png' || !value.startsWith('iVBORw0KGgo'))
			return value;
		const index = images.get(value) ?? images.size + 1;
		images.set(value, index);
		return `[attached image ${index}]`;
	});
	return { facts, json, images: [...images.keys()] };
}

const codePartPrompt = [
	'Implement every judge row in wave-work dependency order, including a single row. No markdown.',
	'Return one JSON object with only a files array and exactly one {path, content} entry per distinct prepared .svelte path. Use the mandatory parts map as the exact file assignment. Write complete source in content. Do not encode the bundle as a string.',
	'Use each row’s exact repo-relative target = path. Combine rows sharing a path in one complete, compilable Svelte component.',
	'Mark each requested part exactly once in its file with data-part="<exact name>" using the exact part value.',
	'Treat row content as a design instruction. Implement it with working, accessible UI and labels. Do not copy instructions literally.',
	'Respect componentName and sharedDependencies. Use the existing application shell and its scope control. Do not duplicate the scope switch or navigation. Read the supplied scope and avoid inert controls.',
	propsPrompt
].join(' ');

const cropPrompt = [
	'Return two flat maps with identical keys, one key for each exact section id from plan-sections output and each exact shared name from plan-shared output.',
	'No nested shared components or extra keys. Use the actual capture artboardId for both values of each key.',
	'For "selected DOM elements per main section and shared component" return {selector, artboardId} strings using an exact selector from the DOM element inventory.',
	'For "union bounding box crops" return {artboardId, x, y, width, height} for the union of matching elements.',
	'Use integer pixel bounds within the rendered artboard, nonnegative x and y, and positive width and height.'
].join(' ');

function codeInstructions(facts: Record<string, unknown>) {
	return facts['approved design'] ? codePartPrompt + ' ' + designPrompt(facts) : codePartPrompt;
}

function stepPrompt(name: string, id: string, prompt: string, facts: Record<string, unknown>) {
	if (name === 'UIPlanFactory' && id === 'infer-data') {
		const inventory = facts['DOM element inventory'];
		const text = typeof inventory === 'string' ? inventory : JSON.stringify(inventory);
		const suffix = '\nDOM element inventory:\n' + text;
		if (text && prompt.endsWith(suffix)) return prompt.slice(0, -suffix.length);
	}
	if (name === 'UIBuildFactory' && id === 'code-part') return codeInstructions(facts);
	if (name === 'UIPlanFactory' && id === 'select-and-crop') return cropPrompt;
	return prompt;
}

function stepOutput(name: string, step: Run.FactoryRunStepSpec, sample?: FactoryJsonValue) {
	if (name === 'UIBuildFactory' && step.id === 'code-part') return { example: undefined, hint: '' };
	const example = modelShape(name, step, sample);
	const hint = name === 'UIPlanFactory' && step.id === 'select-and-crop' ? '' : shapeHint(example);
	return { example, hint };
}

function modelSelection(step: Run.FactoryRunStepSpec, rung?: FactoryAiLadderRung) {
	const model = rung?.model ?? step.ai?.model ?? LUNA;
	const effort = rung?.effort ?? step.ai?.effort ?? 'medium';
	return { model, effort };
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung,
	shapeExample?: FactoryJsonValue
) {
	const outputs = step.outputs ?? [];
	const { model, effort } = modelSelection(step, rung);
	const output = stepOutput(ctx.spec.name, step, shapeExample);
	const { example } = output;
	// Keep the schema, but never prime a bound reviewer with a successful mock verdict.
	const boundEye =
		ctx.spec.name === 'UIBuildFactory' && step.id === 'test-part-and-eye-review' && ctx.uiEyeFacts;
	const hint = boundEye ? '' : output.hint;
	// Allow the previous three-argument loader while the facts-aware schema lands.
	const stepFields: (
		outputs: string[],
		model: string,
		example: unknown,
		facts: Record<string, unknown>
	) => ReturnType<typeof loadFields> = loadFields;
	return async (
		request: Pick<
			Run.FactoryRunModelRequest,
			'prompt' | 'systemPrompt' | 'temperature' | 'maxTokens' | 'outputMode'
		> & { facts: Record<string, unknown> }
	) => {
		const input = modelFacts(ctx, step, request.facts);
		const { facts, images, json } = input;
		const fields = 'fields' in input ? input.fields : stepFields(outputs, model, example, facts);
		const text = request.outputMode === 'text';
		if (text && 'fields' in input)
			throw modelError('E_MODEL_OUTPUT', 'UI files require structured output.');
		const schema = text ? z.string() : fields.schema;
		const promptText =
			'prompt' in input ? input.prompt : stepPrompt(ctx.spec.name, step.id, request.prompt, facts);
		const basePrompt = `${promptText}${text ? '' : hint + fields.hint}\n\nFacts:\n${json}`;
		const data = await callModelOnce(ctx, step, rung, {
			systemPrompt: request.systemPrompt,
			outputMode: request.outputMode,
			maxTokens: request.maxTokens,
			temperature: request.temperature,
			model,
			effort,
			prompt: basePrompt,
			...(images?.length ? { images } : {}),
			schema
		});
		return text ? data : fields.restore(data);
	};
}
