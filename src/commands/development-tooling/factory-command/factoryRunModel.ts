// @harness-uid u_kw7hf3onif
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
export const mockPaidCallGuard: FactoryRunModelCaller = async (request) => {
	throw coded('E_PAID_CALL_IN_MOCK', `step ${request.stepId} tried a paid model call in MOCK`);
};

/** Run spend ledger: the CLI budget, else the plan's maxRunUsd. */
export function runLedger(spec: FactoryRunSpec, budgetUsd?: number): FactorySpendLedger {
	const maxRunUsd = budgetUsd ?? spec.budget?.maxRunUsd ?? 5;
	return new FactorySpendLedger({ maxRunUsd, reserveBeforeCallUsd: DEFAULT_RESERVE_USD });
}

function reserve(
	ctx: FactoryPaidModelContext,
	step: FactoryRunStepSpec,
	rung?: FactoryAiLadderRung
): number {
	const base =
		step.ai?.spendCap?.perRunUsd ?? ctx.spec.budget?.reserveBeforeCallUsd ?? DEFAULT_RESERVE_USD;
	const amount = rung?.maxBudgetUsd !== undefined ? Math.min(base, rung.maxBudgetUsd) : base;
	try {
		return ctx.ledger.reserve(amount);
	} catch (error) {
		throw coded('E_BUDGET_CAP', error instanceof Error ? error.message : String(error));
	}
}

function stepSchema(step: FactoryRunStepSpec, outputMode?: MuseOutputMode) {
	if (outputMode === 'text') return z.string();
	return z.object(Object.fromEntries((step.outputs ?? []).map((o) => [o, z.unknown()])));
}

/** deps.model for one AI step in a live run: reserve, call, settle the real cost on the ledger. */
export function paidStepModel(
	ctx: FactoryPaidModelContext,
	step: FactoryRunStepSpec,
	rung?: FactoryAiLadderRung
) {
	const model = rung?.model ?? step.ai?.model ?? factoryAiModelConfig.model;
	const effort = rung?.effort ?? step.ai?.effort ?? factoryAiModelConfig.effort;
	return async (request: {
		prompt: string;
		systemPrompt?: string;
		facts: Record<string, unknown>;
		temperature?: number;
		maxTokens?: number;
		outputMode?: MuseOutputMode;
	}) => {
		const held = reserve(ctx, step, rung);
		try {
			const res = await ctx.caller({
				stepId: step.id,
				model,
				effort,
				systemPrompt: request.systemPrompt,
				prompt: `${request.prompt}\n\nFacts:\n${JSON.stringify(request.facts, null, 2)}`,
				schema: stepSchema(step, request.outputMode),
				maxBudgetUsd: held,
				temperature: request.temperature,
				maxTokens: request.maxTokens,
				outputMode: request.outputMode
			});
			ctx.ledger.settle(held, res.costUsd);
			ctx.tally.paidCalls += 1;
			ctx.tally.costUsd += res.costUsd;
			return res.data;
		} catch (error) {
			ctx.ledger.release(held);
			throw error;
		}
	};
}
