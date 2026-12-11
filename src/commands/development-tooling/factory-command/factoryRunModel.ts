// @harness-uid u_kw7hf3onif
import type { FactoryJsonValue } from './factoryBuild.types';
import { z } from 'zod';
import {
	DESIGN_STEP_MUSE_TEMPERATURE,
	MuseMetaAdapter,
	isMuseModel,
	type FactoryAiLadderRung,
	type MuseOutputMode
} from '../../../../packages/factory-runtime/src';
import { FactorySpendLedger } from '../../../../packages/factory-runtime/src/workflows/factory-line/FactorySpendLedger';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import type { FactoryRunModelCaller, FactoryRunSpec, FactoryRunStepSpec } from './factoryRun.types';
import type { FactoryPaidModelContext } from './factoryRunModel.types';

const DEFAULT_RESERVE_USD = 0.3;
const DESIGN_STEP_ID_PATTERN = /(?:^|[-_])(design|draw|redraw|sheet)(?:[-_]|$)/i;

function defaultMuseTemperature(stepId: string, temperature?: number): number | undefined {
	if (temperature !== undefined) return temperature;
	return DESIGN_STEP_ID_PATTERN.test(stepId) ? DESIGN_STEP_MUSE_TEMPERATURE : undefined;
}

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

/** The live model path: routes `muse-*` to MuseMetaAdapter and `claude-*` to structuredDesignCall. */
export function liveModelCaller(cwd: string, museAdapter?: MuseMetaAdapter): FactoryRunModelCaller {
	let cachedMuse = museAdapter;
	return async (request) => {
		if (isMuseModel(request.model)) {
			cachedMuse ??= new MuseMetaAdapter();
			const res = await cachedMuse.callStructured({
				model: request.model,
				prompt: request.prompt,
				systemPrompt: request.systemPrompt,
				schema: request.schema,
				maxBudgetUsd: request.maxBudgetUsd,
				maxTokens: request.maxTokens,
				temperature: defaultMuseTemperature(request.stepId, request.temperature),
				outputMode: request.outputMode,
				signal: AbortSignal.timeout(300_000)
			});
			return { model: res.model, costUsd: res.costUsd, data: res.data };
		}
		const res = await structuredDesignCall(cwd, {
			model: request.model,
			effort: request.effort,
			prompt: request.prompt,
			schema: request.schema,
			budget: request.maxBudgetUsd,
			signal: AbortSignal.timeout(300_000)
		});
		return { model: res.model, costUsd: res.costUsd, data: res.data };
	};
}

/** A caller that refuses: the --mock run hands this to anything that would pay. */
export const mockPaidCallGuard: FactoryRunModelCaller = async (
	request: Parameters<FactoryRunModelCaller>[0]
) => {
	throw coded('E_PAID_CALL_IN_MOCK', `step ${request.stepId} tried a paid model call in MOCK`);
};

/** Run spend ledger: the CLI budget, else the plan's maxRunUsd. */
export function runLedger(spec: FactoryRunSpec, budgetUsd?: number): FactorySpendLedger {
	const maxRunUsd = budgetUsd ?? spec.budget?.maxRunUsd ?? 5;
	return new FactorySpendLedger({ maxRunUsd, reserveBeforeCallUsd: DEFAULT_RESERVE_USD });
}

function stepReserve(ctx: FactoryPaidModelContext, step: FactoryRunStepSpec) {
	return (
		step.ai?.spendCap?.perRunUsd ?? ctx.spec.budget?.reserveBeforeCallUsd ?? DEFAULT_RESERVE_USD
	);
}

function reserve(
	ctx: FactoryPaidModelContext,
	step: FactoryRunStepSpec,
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

const MAX_MUSE_RUN_RETRIES = 2;

function isMuseBadOutput(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 'E_MUSE_BAD_OUTPUT';
}

function retryHint(basePrompt: string, outputs: string[], error: unknown): string {
	const detail = error instanceof Error ? error.message : String(error);
	return `${basePrompt}\n\nPrevious JSON failed validation (${detail}). Return ONLY a valid JSON object containing these exact top-level keys: ${outputs.join(', ')}.`;
}

async function callModelOnce(
	ctx: FactoryPaidModelContext,
	step: FactoryRunStepSpec,
	rung: FactoryAiLadderRung | undefined,
	params: {
		model: string;
		effort: string;
		prompt: string;
		systemPrompt?: string;
		schema: z.ZodType;
		temperature?: number;
		maxTokens?: number;
		outputMode?: MuseOutputMode;
	}
) {
	const held = reserve(ctx, step, rung);
	try {
		const res = await ctx.caller({ stepId: step.id, ...params, maxBudgetUsd: held });
		ctx.ledger.settle(held, res.costUsd);
		ctx.tally.paidCalls += 1;
		ctx.tally.costUsd += res.costUsd;
		return res.data;
	} catch (error) {
		ctx.ledger.release(held);
		throw error;
	}
}

function stepModelTarget(step: FactoryRunStepSpec, rung?: FactoryAiLadderRung) {
	const model = rung?.model ?? step.ai?.model ?? factoryAiModelConfig.model;
	const effort = rung?.effort ?? step.ai?.effort ?? factoryAiModelConfig.effort;
	const maxTries = isMuseModel(model) ? MAX_MUSE_RUN_RETRIES + 1 : 1;
	return { model, effort, maxTries };
}

function shapeHint(shapeExample: unknown): string {
	if (shapeExample === undefined) return '';
	const json = JSON.stringify(shapeExample);
	if (!json) return '';
	const preview = json.length > 1500 ? `${json.slice(0, 1500)}...` : json;
	return `\n\nExpected output JSON shape (preserve these exact field names and array/object types, populated with real values from Facts):\n${preview}`;
}

const nonEmptyLists = new Set([
	'element-inventory.artboards',
	'element-inventory.artboards.elements'
]);

function outputSchema(sample: unknown, path: string, depth = 0): z.ZodType {
	if (depth >= 6) return z.unknown();
	if (Array.isArray(sample)) {
		const items = z.array(outputSchema(sample[0], path, depth + 1));
		return nonEmptyLists.has(path) ? items.min(1) : items;
	}
	if (sample !== null && typeof sample === 'object') {
		const fields = Object.entries(sample).map(([key, value]) => [
			key,
			outputSchema(value, path + '.' + key, depth + 1)
		]);
		return z.looseObject(Object.fromEntries(fields));
	}
	if (typeof sample === 'string') return z.string();
	if (typeof sample === 'boolean') return z.boolean();
	if (typeof sample === 'number') return z.number();
	return z.unknown();
}

// Claude rejects descriptive property names. Alias the whole row so an existing field0 cannot collide.
function stepFields(outputs: string[], model: string, sample: unknown) {
	const alias = model.startsWith('claude-') && outputs.some((key) => !/^[a-zA-Z0-9_-]+$/.test(key));
	const values = sample && typeof sample === 'object' ? (sample as Record<string, unknown>) : {};
	const names = outputs.map((key, i) => (alias ? 'field' + i : key));
	const schema = z.object(
		Object.fromEntries(outputs.map((key, i) => [names[i]!, outputSchema(values[key], key)]))
	);
	const mapping = outputs.map((key, i) => [names[i]!, key] as const);
	const hint = alias
		? '\nUse these JSON property names for the corresponding outputs: ' +
			JSON.stringify(Object.fromEntries(mapping))
		: '';
	function restore(data: unknown) {
		if (!alias) return data;
		const parsed = schema.parse(data);
		return Object.fromEntries(mapping.map(([name, key]) => [key, parsed[name]]));
	}
	return { schema, hint, restore };
}

// Diagnosis is text-only. Preserve the actual PNG in step outputs and receipts.
function diagnosisFact(key: string, value: unknown) {
	return key === 'resultSheetPng' && typeof value === 'string' && value.startsWith('iVBOR')
		? '[PNG omitted from diagnosis]'
		: value;
}

function modelFacts(name: string, step: string, facts: Record<string, unknown>) {
	// UIPlanFactory infer-data asks only for the DOM inventory. Later steps still need the captures.
	if (name === 'UIPlanFactory' && step === 'infer-data') {
		const entries = Object.entries(facts).filter(
			([key]) => key.toLowerCase().replace(/[^a-z0-9]/g, '') === 'domelementinventory'
		);
		return JSON.stringify(Object.fromEntries(entries));
	}
	const diagnosis = name === 'TestFactory' && step === 'diagnose-failures';
	return JSON.stringify(facts, diagnosis ? diagnosisFact : undefined, 2);
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: FactoryRunStepSpec,
	rung?: FactoryAiLadderRung,
	shapeExample?: FactoryJsonValue
) {
	const outputs = step.outputs ?? [];
	const { model, effort, maxTries } = stepModelTarget(step, rung);
	const hint = shapeHint(shapeExample);
	return async (request: {
		prompt: string;
		systemPrompt?: string;
		facts: Record<string, unknown>;
		temperature?: number;
		maxTokens?: number;
		outputMode?: MuseOutputMode;
	}) => {
		const fields = stepFields(outputs, model, shapeExample);
		const text = request.outputMode === 'text';
		const schema = text ? z.string() : fields.schema;
		const facts = modelFacts(ctx.spec.name, step.id, request.facts);
		const basePrompt = `${request.prompt}${text ? '' : hint + fields.hint}\n\nFacts:\n${facts}`;
		let prompt = basePrompt;
		for (let attempt = 1; attempt <= maxTries; attempt += 1) {
			try {
				const data = await callModelOnce(ctx, step, rung, {
					model,
					effort,
					prompt,
					systemPrompt: request.systemPrompt,
					schema,
					temperature: request.temperature,
					maxTokens: request.maxTokens,
					outputMode: request.outputMode
				});
				return text ? data : fields.restore(data);
			} catch (error) {
				if (attempt < maxTries && isMuseBadOutput(error)) {
					prompt = retryHint(basePrompt, outputs, error);
					continue;
				}
				throw error;
			}
		}
		throw coded('E_MUSE_BAD_OUTPUT', `step ${step.id} exhausted Muse retries`);
	};
}
