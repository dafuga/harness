// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { FactorySpec } from '../../../../packages/factory-runtime/src';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryJudgeRow,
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

type PartContractReply = z.infer<typeof partContractReplySchema>;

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

/** Step 3: one Sonnet 5.5 high call per part, all in parallel; refuses bad replies. */
export async function writePartContracts(
	spec: FactorySpec,
	parts: FactoryPlannedPart[],
	options: { budgetUsd: number; caller: FactoryPlanModelCaller; paid: boolean }
): Promise<{ parts: FactoryPlannedPart[]; costUsd: number; modelCalls: FactoryPlanModelCall[] }> {
	const { model, effort } = factoryAiModelConfig;
	const maxBudgetUsd = Math.max(0.01, options.budgetUsd / Math.max(1, parts.length));
	const replies = await Promise.all(
		parts.map(async (part) => {
			const prompt = contractPrompt(spec, part);
			const request = { role: 'part-contract' as const, unitId: part.unitId, model, effort };
			const res = await options.caller({
				...request,
				prompt,
				schema: partContractReplySchema,
				maxBudgetUsd
			});
			const call = { ...request, costUsd: res.costUsd, paid: options.paid };
			return { part: applyReply(part, parseReply(part, res.data)), call };
		})
	);
	const modelCalls = replies.map((reply) => reply.call);
	const costUsd = modelCalls.reduce((sum, call) => sum + call.costUsd, 0);
	if (costUsd > options.budgetUsd) {
		throw new ExpectedCliError(
			`over-budget: spent $${costUsd.toFixed(2)} of the $${options.budgetUsd.toFixed(2)} budget.`
		);
	}
	return { parts: replies.map((reply) => reply.part), costUsd, modelCalls };
}
