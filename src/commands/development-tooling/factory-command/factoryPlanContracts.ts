// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import {
	parseLadderRungString,
	type FactoryAiLadderRung,
	type FactorySpec
} from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryJudgeRow,
	FactoryPartContractReply as PartContractReply,
	FactoryPlanModelCall,
	FactoryPlanModelCaller,
	FactoryPlannedPart
} from './factoryPlan.types';

const testRowSchema = z
	.object({
		id: z.string().min(1),
		lane: z.enum(['call', 'cli', 'transition', 'flow-replay', 'failure', 'ai-replay']),
		description: z.string().min(1),
		scenario: z.enum(['success', 'refused-action', 'model-failure', 'failure', 'transition']),
		checkMode: z.enum(['contract', 'tools-inputs-shape']),
		inputs: z.array(z.string()),
		expectedTools: z.array(z.string()).optional(),
		expectedOutputFields: z.array(z.string()).optional(),
		fixture: z.string().optional()
	})
	.strict();

/** Reply every part-contract call must match exactly; unknown fields are refused. */
export const partContractReplySchema = z
	.object({
		inputs: z.array(z.string()),
		outputs: z.array(z.string()),
		errors: z.array(z.string()),
		testRows: z.array(testRowSchema).min(1)
	})
	.strict();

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
		testRows: part.judgeRows.map((row) => ({ ...row, inputs: rowInputs(row, part) }))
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

function refuseOutside(unitId: string, what: string, used: string[], allowed: string[]): void {
	const unknown = used.find((name) => !allowed.includes(name));
	if (unknown) {
		throw new ExpectedCliError(`bad-row: ${what} of ${unitId} uses ${unknown}, which it lacks.`);
	}
}

function parseReply(part: FactoryPlannedPart, data: unknown): PartContractReply {
	const parsed = partContractReplySchema.safeParse(data);
	if (!parsed.success) {
		const unknownField = parsed.error.issues.find((issue) => issue.code === 'unrecognized_keys');
		const kind = unknownField ? 'unknown-field' : 'bad-shape';
		throw new ExpectedCliError(
			`${kind}: the contract reply for ${part.unitId} was refused: ${parsed.error.issues[0]?.message}`
		);
	}
	const reply = parsed.data;
	refuseOutside(part.unitId, 'the contract', reply.inputs, part.contract.inputs);
	refuseOutside(part.unitId, 'the contract', reply.outputs, part.contract.outputs);
	for (const row of reply.testRows) {
		refuseOutside(part.unitId, `row ${row.id}`, row.inputs, reply.inputs);
		refuseOutside(part.unitId, `row ${row.id}`, row.expectedOutputFields ?? [], reply.outputs);
	}
	return reply;
}

function contractPrompt(spec: FactorySpec, part: FactoryPlannedPart): string {
	const step = spec.steps.find((candidate) => candidate.id === part.stepId);
	return [
		`Write the contract and test rows for part ${part.unitId} of factory "${spec.name}".`,
		'Use only the step inputs and outputs. Every test row names the inputs it feeds in.',
		'Return ONLY valid JSON with exact keys: inputs, outputs, errors, testRows.',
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
}): FactoryAiLadderRung[] {
	const base = basePlanModelLadder(options);
	const cap = (options.maxModel ?? options.env?.HARNESS_FACTORY_MAX_MODEL)?.trim();
	if (!cap) return base;
	const capModel = parseLadderRungString(cap).model;
	const capIndex = base.findIndex((rung) => rung.model === capModel);
	if (capIndex < 0) {
		const valid = base.map((rung) => rung.model).join(' -> ');
		throw new ExpectedCliError(
			`invalid-max-model: "${cap}" is not in the plan model ladder (${valid}).`
		);
	}
	return base.slice(0, capIndex + 1);
}

async function writeSinglePartContract(
	spec: FactorySpec,
	part: FactoryPlannedPart,
	opts: {
		ladder: FactoryAiLadderRung[];
		maxBudgetUsd: number;
		caller: FactoryPlanModelCaller;
		paid: boolean;
	}
): Promise<{ part: FactoryPlannedPart; calls: FactoryPlanModelCall[] }> {
	const prompt = contractPrompt(spec, part);
	const calls: FactoryPlanModelCall[] = [];
	let lastError: unknown;
	for (const rung of opts.ladder) {
		const req = { role: 'part-contract' as const, unitId: part.unitId, ...rung };
		try {
			const res = await opts.caller({
				...req,
				prompt,
				schema: partContractReplySchema,
				maxBudgetUsd: opts.maxBudgetUsd
			});
			calls.push({ ...req, costUsd: res.costUsd, paid: opts.paid });
			return { part: applyReply(part, parseReply(part, res.data)), calls };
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
	const replies = await Promise.all(
		parts.map((part) =>
			writeSinglePartContract(spec, part, {
				ladder,
				maxBudgetUsd,
				caller: options.caller,
				paid: options.paid
			})
		)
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
