// @harness-uid u_kw7hf3onif
import {
	isMuseModel,
	parseLadderRungString,
	type FactoryAiLadderRung,
	type FactorySpec
} from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import {
	GEMINI_FALLBACK_MODEL,
	isProviderDisabled,
	parseDisabledProviders
} from './factoryRunFallback';
import type {
	FactoryJudgeRow,
	FactoryPartContractReply as PartContractReply,
	FactoryPlanModelCall,
	FactoryPlanModelCaller,
	FactoryPlannedPart
} from './factoryPlan.types';
import {
	dataActionReplyGuidance,
	deriveRowActionReplies
} from './factoryPlanActionReplies';
import {
	buildSchemaRetryPrompt,
	contractPromptGuidance,
	isRetryableSchemaError,
	looseMuseReplySchema,
	parsePartContractReply,
	partContractReplySchema
} from './factoryPlanNormalize';

export { partContractReplySchema } from './factoryPlanNormalize';

const MAX_MUSE_SCHEMA_RETRIES = 2;

function rowInputs(row: FactoryJudgeRow, part: FactoryPlannedPart): string[] {
	const feedsInputs = row.scenario === 'success' || row.scenario === 'refused-action';
	return feedsInputs && row.lane !== 'flow-replay' ? [...part.contract.inputs] : [];
}

/** The fixture reply the --mock fake model gives for a part (also a valid live reply). */
export function partContractReply(part: FactoryPlannedPart): PartContractReply {
	return {
		inputs: [...part.contract.inputs],
		outputs: [...part.contract.outputs],
		errors: [...part.contract.errors],
		testRows: part.judgeRows.map((row) => {
			const actionReplies = row.actionReplies ?? deriveRowActionReplies(part, row);
			return {
				...row,
				inputs: rowInputs(row, part),
				...(actionReplies ? { actionReplies } : {})
			};
		})
	};
}

/** Fake model for --mock: answers through the live caller path from the code-only parts, at no cost. */
export function createMockPlanCaller(parts: FactoryPlannedPart[]): FactoryPlanModelCaller {
	return async (request) => {
		const part = parts.find((candidate) => candidate.unitId === request.unitId);
		if (!part) throw new Error(`mock model has no part ${request.unitId}`);
		return { model: request.model, costUsd: 0, data: partContractReply(part) };
	};
}

function contractPrompt(spec: FactorySpec, part: FactoryPlannedPart): string {
	const step = spec.steps.find((candidate) => candidate.id === part.stepId);
	return [
		`Write the contract and test rows for part ${part.unitId} of factory "${spec.name}".`,
		'Use only the step inputs and outputs. Every test row names the inputs it feeds in.',
		...contractPromptGuidance(),
		...dataActionReplyGuidance(part, step?.outsideActions),
		`Step:\n${JSON.stringify(step)}`,
		`Code-only draft:\n${JSON.stringify(partContractReply(part))}`
	].join('\n');
}

function applyReply(part: FactoryPlannedPart, reply: PartContractReply): FactoryPlannedPart {
	return {
		...part,
		contract: {
			...part.contract,
			inputs: reply.inputs,
			outputs: reply.outputs,
			errors: reply.errors
		},
		judgeRows: reply.testRows
	};
}

function basePlanModelLadder(options: {
	modelLadder?: FactoryAiLadderRung[];
	model?: string;
}): FactoryAiLadderRung[] {
	if (options.model) return [parseLadderRungString(options.model)];
	if (options.modelLadder && options.modelLadder.length > 0) {
		return options.modelLadder.map((rung) => ({ ...rung }));
	}
	return factoryAiModelLadder.map((rung) => ({ ...rung }));
}

/** Resolve the ordered model ladder for plan-factory AI calls, applying optional single-model or max-model cap. */
export function resolvePlanModelLadder(options: {
	modelLadder?: FactoryAiLadderRung[];
	model?: string;
	maxModel?: string;
	env?: Record<string, string | undefined>;
	disabledProviders?: ReadonlySet<string> | readonly string[];
}): FactoryAiLadderRung[] {
	const disabled = parseDisabledProviders(options.disabledProviders, options.env);
	const base = basePlanModelLadder(options).filter(
		(rung) => !isProviderDisabled(rung.model, disabled)
	);
	if (base.length === 0) {
		throw new ExpectedCliError(
			'disabled-provider: all configured model ladder providers are disabled.'
		);
	}
	const cap = (options.maxModel ?? options.env?.HARNESS_FACTORY_MAX_MODEL)?.trim();
	if (!cap) return base;
	const capModel = parseLadderRungString(cap).model;
	const capIndex = base.findIndex((rung) => rung.model === capModel);
	if (capIndex < 0) {
		if (
			capModel === GEMINI_FALLBACK_MODEL &&
			!isProviderDisabled(GEMINI_FALLBACK_MODEL, disabled)
		) {
			const ember = base.find((rung) => isMuseModel(rung.model));
			// Hydrogen is dispatched only by the quota-checked fallback path.
			if (ember) return [ember];
		}
		const valid = base.map((rung) => rung.model).join(' -> ');
		throw new ExpectedCliError(
			`invalid-max-model: "${cap}" is not in the plan model ladder (${valid}).`
		);
	}
	return base.slice(0, capIndex + 1);
}

function isPaidInMockError(error: unknown): boolean {
	return (error as { code?: string } | null)?.code === 'E_PAID_CALL_IN_MOCK';
}

function nextRetryPrompt(
	basePrompt: string,
	error: unknown,
	canRetry: boolean
): string | undefined {
	if (!canRetry || !isRetryableSchemaError(error as Parameters<typeof isRetryableSchemaError>[0])) {
		return undefined;
	}
	const detail = error instanceof Error ? error.message : String(error);
	return buildSchemaRetryPrompt(basePrompt, detail);
}

async function callRungWithRetries(
	part: FactoryPlannedPart,
	rung: FactoryAiLadderRung,
	basePrompt: string,
	opts: { maxBudgetUsd: number; caller: FactoryPlanModelCaller; paid: boolean }
): Promise<{ part: FactoryPlannedPart; calls: FactoryPlanModelCall[] }> {
	const req = { role: 'part-contract' as const, unitId: part.unitId, ...rung };
	const muse = isMuseModel(rung.model);
	const maxAttempts = muse ? MAX_MUSE_SCHEMA_RETRIES + 1 : 1;
	const calls: FactoryPlanModelCall[] = [];
	let currentPrompt = basePrompt;
	let lastError: unknown;
	for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
		try {
			const res = await opts.caller({
				...req,
				prompt: currentPrompt,
				schema: muse ? looseMuseReplySchema : partContractReplySchema,
				maxBudgetUsd: opts.maxBudgetUsd
			});
			calls.push({ ...req, costUsd: res.costUsd, paid: opts.paid });
			const payload = res.data as object | string | number | boolean | null | undefined;
			return { part: applyReply(part, parsePartContractReply(part, payload)), calls };
		} catch (error) {
			lastError = error;
			if (isPaidInMockError(error)) throw error;
			const retryPrompt = nextRetryPrompt(basePrompt, error, muse && attempt < maxAttempts);
			if (!retryPrompt) break;
			currentPrompt = retryPrompt;
		}
	}
	throw lastError;
}

interface SinglePartContractOpts {
	ladder: FactoryAiLadderRung[];
	maxBudgetUsd: number;
	caller: FactoryPlanModelCaller;
	paid: boolean;
}

async function writeSinglePartContract(
	spec: FactorySpec,
	part: FactoryPlannedPart,
	opts: SinglePartContractOpts
): Promise<{ part: FactoryPlannedPart; calls: FactoryPlanModelCall[] }> {
	const basePrompt = contractPrompt(spec, part);
	const calls: FactoryPlanModelCall[] = [];
	let lastError: unknown;
	for (const rung of opts.ladder) {
		try {
			const result = await callRungWithRetries(part, rung, basePrompt, opts);
			calls.push(...result.calls);
			return { part: result.part, calls };
		} catch (error) {
			lastError = error;
			if ((error as { code?: string } | null)?.code === 'E_PAID_CALL_IN_MOCK') throw error;
		}
	}
	throw lastError;
}

/** Step 3: one ladder-routed contract call per part, all in parallel; refuses bad replies. */
export async function writePartContracts(
	spec: FactorySpec,
	parts: FactoryPlannedPart[],
	options: {
		budgetUsd: number;
		caller: FactoryPlanModelCaller;
		paid: boolean;
		ladder?: FactoryAiLadderRung[];
	}
): Promise<{ parts: FactoryPlannedPart[]; costUsd: number; modelCalls: FactoryPlanModelCall[] }> {
	const ladder =
		options.ladder && options.ladder.length > 0 ? options.ladder : [...factoryAiModelLadder];
	const maxBudgetUsd = Math.max(0.01, options.budgetUsd / Math.max(1, parts.length));
	const callOpts = { ladder, maxBudgetUsd, caller: options.caller, paid: options.paid };
	const replies = await Promise.all(
		parts.map((part) => writeSinglePartContract(spec, part, callOpts))
	);
	const modelCalls = replies.flatMap((reply) => reply.calls);
	const costUsd = modelCalls.reduce((sum, call) => sum + call.costUsd, 0);
	if (costUsd > options.budgetUsd) {
		throw new ExpectedCliError(
			`over-budget: spent $${costUsd.toFixed(2)} of the $${options.budgetUsd.toFixed(2)} budget.`
		);
	}
	return { parts: replies.map((reply) => reply.part), costUsd, modelCalls };
}
