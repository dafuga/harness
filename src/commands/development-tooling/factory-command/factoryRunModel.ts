// @harness-uid u_kw7hf3onif
import type { FactoryJsonValue } from './factoryBuild.types';
import { z } from 'zod';
import { codePartInput, codeFactText, designPrompt, propsPrompt } from './factoryRunCodeFacts';
import { stepFields as loadFields, modelShape, shapeHint } from './factoryRunLoad';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type * as Run from './factoryRun.types';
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
	if (['select-and-crop', 'review-crops'].includes(spec.id)) keys.add('artboard captures');
	return Object.fromEntries(Object.entries(facts).filter(([key]) => keys.has(key)));
}

function modelFacts(
	ctx: FactoryPaidModelContext,
	spec: Run.FactoryRunStepSpec,
	facts: Record<string, unknown>
) {
	const { name } = ctx.spec;
	if (name === 'UIBuildFactory' && spec.id === 'code-part') {
		const code = codePartInput(facts, ctx.uiCodeFacts);
		return { ...code, json: JSON.stringify(code.facts, codeFactText, 2) };
	}
	if (name !== 'UIPlanFactory') {
		const diagnosis = name === 'TestFactory' && spec.id === 'diagnose-failures';
		const json = JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2);
		return { facts, images: undefined, json };
	}
	const images = new Map<string, number>();
	const json = JSON.stringify(planFacts(spec, facts), (key, value: unknown) => {
		if (key === 'domBounds' && spec.id !== 'select-and-crop') return undefined;
		if (typeof value !== 'string' || key !== 'png' || !value.startsWith('iVBORw0KGgo'))
			return value;
		const index = images.get(value) ?? images.size + 1;
		images.set(value, index);
		return `[attached image ${index}]`;
	});
	return { facts, json, images: [...images.keys()] };
}

const codePartShape = {
	'ui-part-code': JSON.stringify({
		files: [
			{
				path: 'packages/reports/src/.../Target.svelte',
				content: '<section data-part="Header">...</section>'
			}
		]
	})
};

const codePartPrompt = [
	'Implement every judge row in wave-work dependency order, including a single row. No markdown.',
	'Return ui-part-code as one JSON string containing a files array with exactly one {path, content} entry per distinct prepared .svelte path and no extra files.',
	'Use each row’s exact repo-relative target = path. Combine rows sharing a path in one complete, compilable Svelte component.',
	'Mark each requested part exactly once in its file with data-part="<exact name>" using the exact part value.',
	'Treat row content as a design instruction. Implement it with working, accessible UI and labels. Do not copy instructions literally.',
	'Respect componentName and sharedDependencies. Replace all example values with the current facts.',
	propsPrompt
].join(' ');

const cropPrompt = [
	'Return two flat maps with identical keys, one key for each exact section id from plan-sections output and each exact shared name from plan-shared output. No nested shared components or extra keys. Use the actual capture artboardId for both values of each key.',
	'For "selected DOM elements per main section and shared component" copy exact domBounds selectors from one capture per part. Respect exclusions and omit unrelated siblings and surrounding shell.',
	'Main section rectangles on the same board must be disjoint. Check the entire tight rectangle, including space between selected elements. Exclude every neighbouring heading and its summary. If controls beside a heading plus content below would capture that heading, choose another measured capture where they stack. Always keep every required control and item together on that capture, never trim the crop or drop content to fit. Shared examples may appear inside sections.',
	'For a compound part prefer a single measured parent when it contains exactly the intended content and has the same four edges as the tight union of its children. Equal dimensions alone do not establish ancestry.',
	'Only sections may join multiple exact selectors with comma and space in one selector string. For "union bounding box crops" return {artboardId, x, y, width, height} for the tight union of the selected rectangles.',
	'For each plan-shared name choose one representative visible instance. Return {"selector":"<one exact domBounds selector>","artboardId":"<capture id>"}, never multiple selectors, commas, arrays or a section list. Copy its x, y, width and height unchanged into the matching crop. Never include repeated instances, a navigation rail or a larger wrapper.',
	'Use integer pixel bounds within the rendered artboard, nonnegative x and y, and positive width and height. Select a strict subregion, never the whole artboard. Do not invent geometry.'
].join(' ');

function codeInstructions(facts: Record<string, unknown>) {
	return facts['approved design'] ? codePartPrompt + ' ' + designPrompt : codePartPrompt;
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
	const example =
		name === 'UIBuildFactory' && step.id === 'code-part'
			? codePartShape
			: modelShape(name, step, sample);
	const hint = name === 'UIPlanFactory' && step.id === 'select-and-crop' ? '' : shapeHint(example);
	return { example, hint };
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung,
	shapeExample?: FactoryJsonValue
) {
	const outputs = step.outputs ?? [];
	const model = rung?.model ?? step.ai?.model ?? LUNA;
	const effort = rung?.effort ?? step.ai?.effort ?? 'medium';
	const { example, hint } = stepOutput(ctx.spec.name, step, shapeExample);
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
		const { facts, images, json } = modelFacts(ctx, step, request.facts);
		const fields = stepFields(outputs, model, example, facts);
		const text = request.outputMode === 'text';
		const schema = text ? z.string() : fields.schema;
		const promptText = stepPrompt(ctx.spec.name, step.id, request.prompt, facts);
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
