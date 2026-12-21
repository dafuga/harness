import { isMuseModel, type FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import type {
	FactoryPartContractReply as PartContractReply,
	FactoryPlanModelCall,
	FactoryPlanModelCaller,
	FactoryPlannedPart
} from './factoryPlan.types';
import {
	buildSchemaRetryPrompt,
	isRetryableSchemaError,
	looseMuseReplySchema,
	parsePartContractReply,
	partContractReplySchema
} from './factoryPlanNormalize';

const MAX_MUSE_SCHEMA_RETRIES = 2;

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

function isPaidInMockError(error: unknown): boolean {
	return (error as { code?: string } | null)?.code === 'E_PAID_CALL_IN_MOCK';
}

function nextRetryPrompt(
	basePrompt: string,
	error: unknown,
	canRetry: boolean
): string | undefined {
	const candidate = error as
		| Error
		| { code?: string; message?: string }
		| string
		| null
		| undefined;
	if (!canRetry || !isRetryableSchemaError(candidate)) return undefined;
	const detail = error instanceof Error ? error.message : String(error);
	return buildSchemaRetryPrompt(basePrompt, detail);
}

export async function callRungWithRetries(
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
