// @harness-uid u_mivrfzcqpq
import { z } from 'zod';
import {
	factorySpecSchema,
	isMuseModel,
	parseLadderRungString,
	type FactoryAiLadderRung,
	type FactorySpecInput,
	type FactoryValidationIssue
} from '../../../../packages/factory-runtime/src';
import { factoryAiModelLadder } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryDesignDrawInput,
	FactoryDesignDrawResult,
	FactoryDesignModelCall,
	FactoryDesignModelRole
} from './factoryDesign.types';
import { checkFactoryDesign } from './factoryDesignCheck';

export const FACTORY_DESIGN_MAX_FIX_ROUNDS = 2;

const V1_RULES =
	'Follow factory.json v1 (schemaVersion 1). Every state is reachable and has a way out; every outside action has a permission and a failure row. Return only valid JSON.';

const looseMuseSpecSchema = z.record(z.string(), z.unknown());

let cachedSchemaJson: string | undefined;

function schemaGuidance(): string {
	cachedSchemaJson ??= JSON.stringify(
		z.toJSONSchema(factorySpecSchema, { io: 'input', target: 'draft-07' })
	);
	return `JSON Schema (draft-07):\n${cachedSchemaJson}`;
}

function listProblems(issues: FactoryValidationIssue[]): string {
	return issues.map((issue) => `- ${issue.rule} at ${issue.path}: ${issue.message}`).join('\n');
}

function baseDesignModelLadder(options: {
	modelLadder?: FactoryAiLadderRung[];
	model?: string;
}): FactoryAiLadderRung[] {
	if (options.model) return [parseLadderRungString(options.model)];
	if (options.modelLadder && options.modelLadder.length > 0) {
		return options.modelLadder.map((rung) => ({ ...rung }));
	}
	return factoryAiModelLadder.map((rung) => ({ ...rung }));
}

/** Resolve the ordered model ladder for design-factory AI calls, applying optional --model / --max-model cap. */
export function resolveDesignModelLadder(options: {
	modelLadder?: FactoryAiLadderRung[];
	model?: string;
	maxModel?: string;
	env?: Record<string, string | undefined>;
}): FactoryAiLadderRung[] {
	const base = baseDesignModelLadder(options);
	const cap = (options.maxModel ?? options.env?.HARNESS_FACTORY_MAX_MODEL)?.trim();
	if (!cap) return base;
	const capModel = parseLadderRungString(cap).model;
	const capIndex = base.findIndex((rung) => rung.model === capModel);
	if (capIndex < 0) {
		const valid = base.map((rung) => rung.model).join(' -> ');
		throw new ExpectedCliError(
			`invalid-max-model: "${cap}" is not in the design model ladder (${valid}).`
		);
	}
	return base.slice(0, capIndex + 1);
}

function isFatalError(error: unknown): boolean {
	if (error instanceof ExpectedCliError && error.message.startsWith('over-budget:')) return true;
	const code = (error as { code?: unknown } | undefined)?.code;
	return code === 'E_PAID_CALL_IN_MOCK' || code === 'E_MUSE_CAP_REACHED';
}

async function callRung(
	input: FactoryDesignDrawInput,
	state: { costUsd: number; calls: FactoryDesignModelCall[] },
	rung: FactoryAiLadderRung,
	args: { role: FactoryDesignModelRole; prompt: string }
): Promise<unknown> {
	let response;
	try {
		response = await input.caller({
			role: args.role,
			model: rung.model,
			effort: rung.effort,
			prompt: args.prompt,
			schema: isMuseModel(rung.model) ? looseMuseSpecSchema : factorySpecSchema,
			maxBudgetUsd: Math.max(0.01, input.budgetUsd - state.costUsd)
		});
	} catch (error) {
		if (isFatalError(error)) throw error;
		const reason = error instanceof Error ? error.message : String(error);
		throw new ExpectedCliError(`model-failed: the ${args.role} call failed: ${reason}`);
	}
	state.costUsd += response.costUsd;
	state.calls.push({
		role: args.role,
		model: rung.model,
		effort: rung.effort,
		costUsd: response.costUsd,
		paid: input.paid
	});
	if (state.costUsd > input.budgetUsd) {
		throw new ExpectedCliError(
			`over-budget: spent $${state.costUsd.toFixed(2)} of the $${input.budgetUsd.toFixed(2)} budget.`
		);
	}
	return response.data;
}

function drawPrompt(input: FactoryDesignDrawInput, rung: FactoryAiLadderRung): string {
	const parts = [`Draw factory.json v1 for factory "${input.name}". ${V1_RULES}`];
	if (isMuseModel(rung.model)) parts.push(schemaGuidance());
	parts.push(`Brief:\n${input.brief}`);
	return parts.join('\n');
}

async function drawOnRung(
	input: FactoryDesignDrawInput,
	state: { costUsd: number; calls: FactoryDesignModelCall[] },
	rung: FactoryAiLadderRung
): Promise<FactoryDesignDrawResult> {
	const brief = `Brief:\n${input.brief}`;
	let draft = await callRung(input, state, rung, { role: 'draw', prompt: drawPrompt(input, rung) });
	let check = checkFactoryDesign(draft as FactorySpecInput, { examples: input.examples });
	let selfFixRounds = 0;
	while (!check.valid && selfFixRounds < FACTORY_DESIGN_MAX_FIX_ROUNDS) {
		selfFixRounds += 1;
		const prompt = `Fix factory.json v1 for "${input.name}". ${V1_RULES}\n${brief}\nDraft:\n${JSON.stringify(draft, null, 2)}\nProblems:\n${listProblems(check.issues)}`;
		draft = await callRung(input, state, rung, { role: 'self-fix', prompt });
		check = checkFactoryDesign(draft as FactorySpecInput, { examples: input.examples });
	}
	if (!check.valid || !check.spec) {
		throw new ExpectedCliError(
			`still-failing: factory.json fails its self-check after ${selfFixRounds} fix round(s):\n${listProblems(check.issues)}`
		);
	}
	return {
		spec: check.spec,
		model: rung.model,
		effort: rung.effort,
		costUsd: state.costUsd,
		selfFixRounds,
		modelCalls: state.calls
	};
}

/** Steps 2-4: draw factory.json along the model ladder, self-check it, and fix for up to 2 rounds per rung. */
export async function drawFactoryJson(
	input: FactoryDesignDrawInput
): Promise<FactoryDesignDrawResult> {
	const state = { costUsd: 0, calls: [] as FactoryDesignModelCall[] };
	const ladder = input.ladder?.length ? input.ladder : factoryAiModelLadder;
	let lastError: unknown;
	for (const rung of ladder) {
		try {
			return await drawOnRung(input, state, rung);
		} catch (error) {
			if (isFatalError(error)) throw error;
			lastError = error;
		}
	}
	throw lastError instanceof Error ? lastError : new ExpectedCliError('model-failed: ladder empty');
}
