// @harness-uid u_kw7hf3onif
import { phase } from '../../../utils/development-tooling/buildTiming';
import { usageRecorder } from './factoryRunUsage';
import type { FactoryJsonValue } from './factoryBuild.types';
import { claudeSubscription, isClaudeModel } from './factoryRunClaude';
import { geminiSubscription, isGeminiModel } from './factoryRunGemini';
import { isMuseModel, museSubscription } from './factoryRunMuse';
import { feedbackDiffImages } from './uiWiringInstructions';
import { z } from 'zod';
import { uiCodeFields } from './factoryRunOutputSchema';
import { stepFields, modelShape, shapeHint } from './factoryRunLoad';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import type * as Run from './factoryRun.types';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import { coded, LUNA, subscriptionCall, subscriptionInput } from './factoryRunModelCodex';

const DEFAULT_RESERVE_USD = 0.3;

/** Legacy provider hints cannot select a paid transport. Keep project config out of the CLI. */
export function liveModelCaller(
	_cwd: string,
	_museAdapter?: Run.FactoryRunOptions['museAdapter']
): Run.FactoryRunModelCaller {
	return async (request) => {
		const cwd = await mkdtemp(join(tmpdir(), 'factory-subscription-'));
		try {
			if (isClaudeModel(request.model))
				return await claudeSubscription(cwd, request, subscriptionInput(request));
			if (isGeminiModel(request.model))
				return await geminiSubscription(cwd, request, subscriptionInput(request));
			if (isMuseModel(request.model))
				return await museSubscription(cwd, request, subscriptionInput(request));
			return await subscriptionCall(cwd, request);
		} finally {
			await rm(cwd, { recursive: true, force: true });
		}
	};
}

/** A caller that refuses: the --mock run hands this to anything that would pay. */
export const mockPaidCallGuard: Run.FactoryRunModelCaller = async (request) => {
	throw coded('E_PAID_CALL_IN_MOCK', `step ${request.stepId} tried a paid model call in MOCK`);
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
		throw coded('E_BUDGET_CAP', error instanceof Error ? error.message : String(error));
	}
}

async function callModelOnce(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung: FactoryAiLadderRung | undefined,
	params: Omit<Run.FactoryRunModelRequest, 'stepId' | 'maxBudgetUsd'>
) {
	const held = reserve(ctx, step, rung);
	const usage = usageRecorder(ctx.tally, ctx.spec.name, step.id);
	try {
		const res = await phase(
			'model',
			() =>
				ctx.caller({
					...params,
					onUsage: usage.report,
					stepId: step.id,
					maxBudgetUsd: held
				}),
			params.model
		);
		usage.finish(res.model, res.usage);
		ctx.ledger.settle(held, res.costUsd);
		if (res.costUsd > 0) ctx.tally.paidCalls += 1;
		ctx.tally.costUsd += res.costUsd;
		return res.data;
	} catch (error) {
		usage.finish(params.model);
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

function modelFacts(name: string, spec: Run.FactoryRunStepSpec, facts: Record<string, unknown>) {
	const step = spec.id;
	// UIPlanFactory infer-data asks only for the DOM inventory. Later steps still need the captures.
	if (name === 'UIPlanFactory' && step === 'infer-data') {
		const entries = Object.entries(facts).filter(
			([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === 'domelementinventory'
		);
		return JSON.stringify(Object.fromEntries(entries));
	}
	if (name === 'UIPlanFactory' && step === 'plan-sections' && spec.inputs?.length) {
		const keys = new Set(spec.inputs);
		return JSON.stringify(Object.fromEntries(Object.entries(facts).filter(([k]) => keys.has(k))));
	}
	const diagnosis = name === 'TestFactory' && step === 'diagnose-failures';
	return JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2);
}

function responseFields(
	name: string,
	step: Run.FactoryRunStepSpec,
	model: string,
	sample?: FactoryJsonValue
) {
	if (name === 'UIBuildFactory' && step.id === 'code-part') return uiCodeFields;
	const example = modelShape(name, step, sample);
	const fields = stepFields(step.outputs ?? [], model, example);
	return { ...fields, prompt: undefined, hint: shapeHint(example) + fields.hint };
}

const HUB_BOUNDARY =
	'Hub page scope overrides conflicting plan rows, examples and sheet chrome. Generate and judge the content area only. Never add or require the sidebar, top bar, account menu, phone tabs, Chief of Staff button or dock, or Work/Personal switch. The assembled shell supplies them. Keep in-content headings, back links, local filters and required actions. Never duplicate a shared shell inside a page. Evaluate shell placement only at assembly. ';

function stepBoundary(specName: string, stepId: string): string {
	return specName === 'UIBuildFactory' && ['code-part', 'test-part-and-eye-review'].includes(stepId)
		? HUB_BOUNDARY
		: '';
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: Run.FactoryRunStepSpec,
	rung?: FactoryAiLadderRung,
	shapeExample?: FactoryJsonValue
) {
	const model = rung?.model ?? step.ai?.model ?? LUNA;
	const effort = rung?.effort ?? step.ai?.effort ?? 'medium';
	const boundary = stepBoundary(ctx.spec.name, step.id);
	return async (
		request: Pick<
			Run.FactoryRunModelRequest,
			'prompt' | 'systemPrompt' | 'temperature' | 'maxTokens' | 'outputMode'
		> & { facts: Record<string, unknown> }
	) => {
		const fields = responseFields(ctx.spec.name, step, model, shapeExample);
		const text = request.outputMode === 'text';
		const facts = modelFacts(ctx.spec.name, step, request.facts);
		const promptText = text ? request.prompt : (fields.prompt ?? request.prompt);
		const images = feedbackDiffImages(request.facts);
		const data = await callModelOnce(ctx, step, rung, {
			systemPrompt: request.systemPrompt,
			outputMode: request.outputMode,
			maxTokens: request.maxTokens,
			temperature: request.temperature,
			...(images ? { images } : {}),
			model,
			effort,
			prompt: `${boundary}${promptText}${text ? '' : fields.hint}\n\nFacts:\n${facts}`,
			schema: text ? z.string() : fields.schema
		});
		return text ? data : fields.restore(data);
	};
}
