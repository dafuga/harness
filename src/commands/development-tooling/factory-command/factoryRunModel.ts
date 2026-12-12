// @harness-uid u_kw7hf3onif
import type { FactoryJsonValue } from './factoryBuild.types';
import { z } from 'zod';
import { stepFields, modelShape, shapeHint } from './factoryRunLoad';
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
	return Object.fromEntries(Object.entries(facts).filter(([key]) => keys.has(key)));
}

function modelFacts(name: string, spec: Run.FactoryRunStepSpec, facts: Record<string, unknown>) {
	if (name !== 'UIPlanFactory') {
		const diagnosis = name === 'TestFactory' && spec.id === 'diagnose-failures';
		return { json: JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2) };
	}
	const images = new Map<string, number>();
	const json = JSON.stringify(planFacts(spec, facts), (key, value: unknown) => {
		if (typeof value !== 'string' || key !== 'png' || !value.startsWith('iVBORw0KGgo'))
			return value;
		const index = images.get(value) ?? images.size + 1;
		images.set(value, index);
		return `[attached image ${index}]`;
	});
	return { json, images: [...images.keys()] };
}

function stepPrompt(name: string, id: string, prompt: string, facts: Record<string, unknown>) {
	if (name === 'UIPlanFactory' && id === 'infer-data') {
		const inventory = facts['DOM element inventory'];
		const text = typeof inventory === 'string' ? inventory : JSON.stringify(inventory);
		const suffix = '\nDOM element inventory:\n' + text;
		if (text && prompt.endsWith(suffix)) return prompt.slice(0, -suffix.length);
	}
	const rows = facts['judge-rows'];
	if (name === 'UIBuildFactory' && id === 'code-part' && Array.isArray(rows) && rows.length > 1)
		return 'Return one complete ui-part-code module covering every judge row in wave dependency order. Use the prepared target and wave-work. Implement each named part with working content, accessible landmarks and labels. Keep the module concise.';
	return prompt;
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
	const example = modelShape(ctx.spec.name, step, shapeExample);
	const hint = shapeHint(example);
	return async (
		request: Pick<
			Run.FactoryRunModelRequest,
			'prompt' | 'systemPrompt' | 'temperature' | 'maxTokens' | 'outputMode'
		> & { facts: Record<string, unknown> }
	) => {
		const fields = stepFields(outputs, model, example);
		const text = request.outputMode === 'text';
		const schema = text ? z.string() : fields.schema;
		const { json, images } = modelFacts(ctx.spec.name, step, request.facts);
		const promptText = stepPrompt(ctx.spec.name, step.id, request.prompt, request.facts);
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
