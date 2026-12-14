// @harness-uid u_mivrfzcqpq
import {
	factorySpecSchema,
	type FactorySpecInput,
	type FactoryValidationIssue
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryDesignDrawInput,
	FactoryDesignDrawResult,
	FactoryDesignModelCall,
	FactoryDesignModelRole
} from './factoryDesign.types';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import { sharedDocShapeLines } from '../../development-tooling/factory-command/factoryBuildDocShapes';
import { checkFactoryDesign } from './factoryDesignCheck';

export const FACTORY_DESIGN_MAX_FIX_ROUNDS = 2;

const V1_RULES =
	'Follow factory.json v1 (schemaVersion 1). Steps may have kind "code", "ai", or "call-factory" (with callFactory: { factory, flow?, modes?: ["mock"|"live"], budgetUsd?, timeoutMs?, inputMap? }). Every state is reachable and has a way out; every outside action has a permission and a failure row.';

function listProblems(issues: FactoryValidationIssue[]): string {
	return issues.map((issue) => `- ${issue.rule} at ${issue.path}: ${issue.message}`).join('\n');
}

async function callModel(
	input: FactoryDesignDrawInput,
	state: { costUsd: number; calls: FactoryDesignModelCall[] },
	role: FactoryDesignModelRole,
	prompt: string
): Promise<unknown> {
	const model = input.model ?? factoryAiModelConfig.model;
	const effort = input.effort ?? factoryAiModelConfig.effort;
	let response;
	try {
		response = await input.caller({
			role,
			model,
			effort,
			prompt,
			schema: factorySpecSchema,
			maxBudgetUsd: Math.max(0.01, input.budgetUsd - state.costUsd)
		});
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new ExpectedCliError(`model-failed: the ${role} call failed: ${reason}`);
	}
	state.costUsd += response.costUsd;
	state.calls.push({
		role,
		model,
		effort,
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

/** Steps 2-4: draw factory.json with the model, self-check it, and fix it for up to 2 rounds. */
export async function drawFactoryJson(
	input: FactoryDesignDrawInput
): Promise<FactoryDesignDrawResult> {
	const state = { costUsd: 0, calls: [] as FactoryDesignModelCall[] };
	const shape = sharedDocShapeLines(['factory.json']).join('\n');
	const brief = `Brief:\n${input.brief}`;
	let draft = await callModel(
		input,
		state,
		'draw',
		`Draw factory.json v1 for factory "${input.name}". ${V1_RULES}\n${shape}\n${brief}`
	);
	let check = checkFactoryDesign(draft as FactorySpecInput, { examples: input.examples });
	let selfFixRounds = 0;
	while (!check.valid && selfFixRounds < FACTORY_DESIGN_MAX_FIX_ROUNDS) {
		selfFixRounds += 1;
		const prompt = `Fix factory.json v1 for "${input.name}". ${V1_RULES}\n${shape}\n${brief}\nDraft:\n${JSON.stringify(draft, null, 2)}\nProblems:\n${listProblems(check.issues)}`;
		draft = await callModel(input, state, 'self-fix', prompt);
		check = checkFactoryDesign(draft as FactorySpecInput, { examples: input.examples });
	}
	if (!check.valid || !check.spec) {
		throw new ExpectedCliError(
			`still-failing: factory.json fails its self-check after ${selfFixRounds} fix round(s):\n${listProblems(check.issues)}`
		);
	}
	return { spec: check.spec, costUsd: state.costUsd, selfFixRounds, modelCalls: state.calls };
}
