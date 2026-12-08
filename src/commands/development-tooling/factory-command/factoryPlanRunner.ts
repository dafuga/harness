// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { validateFactorySpec, type FactorySpec } from '../../../../packages/factory-runtime/src';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryPlanModelCaller,
	FactoryPlanOptions,
	FactoryPlanReceipt,
	FactoryPlannedPart
} from './factoryPlan.types';
import { checkPlanCoverage } from './factoryPlanCoverage';
import { registerFactoryPartsInRegistry } from './factoryPlanRegistry';
import { synthesizeFactoryParts } from './factoryPlanSynthesis';
import { emitFactoryPlan, sortPartsForReview } from './factoryPlanTable';

export const FACTORY_PLAN_MODEL = 'claude-haiku-5-5' as const;
export const FACTORY_PLAN_EFFORT = 'max' as const;

export { checkPlanCoverage, compareFactoryPlanApproval } from './factoryPlanCoverage';
export { registerFactoryPartsInRegistry } from './factoryPlanRegistry';

const anyJsonSchema = z.unknown();

function defaultLiveCaller(cwd: string): FactoryPlanModelCaller {
	return async (request) => {
		const res = await structuredDesignCall(cwd, {
			model: FACTORY_PLAN_MODEL,
			effort: FACTORY_PLAN_EFFORT,
			prompt: request.prompt,
			schema: request.schema,
			budget: request.maxBudgetUsd,
			signal: AbortSignal.timeout(120_000)
		});
		return { model: res.model, costUsd: res.costUsd, data: res.data };
	};
}

function readApprovedFactoryDesign(
	root: string,
	name: string
): { designPath: string; spec: FactorySpec } {
	const designPath = `designs/factories/${name}/factory.json`;
	const fullPath = join(root, designPath);
	if (!existsSync(fullPath)) throw new ExpectedCliError(`Missing factory design: ${designPath}`);
	const raw = JSON.parse(readFileSync(fullPath, 'utf8')) as Record<string, unknown>;
	const validated = validateFactorySpec(raw);
	if (!validated.valid || !validated.spec) {
		throw new ExpectedCliError(
			`Invalid factory design ${designPath}: ${validated.errors.join('; ')}`
		);
	}
	return { designPath, spec: validated.spec };
}

async function runLivePlanCalls(
	spec: FactorySpec,
	budgetUsd: number,
	caller: FactoryPlanModelCaller
): Promise<{ parts: FactoryPlannedPart[]; costUsd: number; notes: string[] }> {
	const baseParts = synthesizeFactoryParts(spec);
	const splitRes = await caller({
		role: 'split',
		model: FACTORY_PLAN_MODEL,
		effort: FACTORY_PLAN_EFFORT,
		prompt: `Split factory "${spec.name}" into registered unit parts:\n${JSON.stringify(spec)}`,
		schema: anyJsonSchema,
		maxBudgetUsd: budgetUsd * 0.25,
		defaultData: baseParts
	});
	const splitParts = Array.isArray(splitRes.data)
		? (splitRes.data as FactoryPlannedPart[])
		: baseParts;
	const perPartBudget = Math.max(0.01, (budgetUsd * 0.5) / Math.max(1, splitParts.length));
	const enriched = await Promise.all(
		splitParts.map((part) =>
			caller({
				role: 'part-contract',
				model: FACTORY_PLAN_MODEL,
				effort: FACTORY_PLAN_EFFORT,
				prompt: `Write contract and judge rows for factory part "${part.name}" (${part.unitId}).`,
				schema: anyJsonSchema,
				maxBudgetUsd: perPartBudget,
				defaultData: part
			})
		)
	);
	const parts = enriched.map((res, i) =>
		res.data && typeof res.data === 'object' ? (res.data as FactoryPlannedPart) : splitParts[i]
	);
	const reviewRes = await caller({
		role: 'plan-review',
		model: FACTORY_PLAN_MODEL,
		effort: FACTORY_PLAN_EFFORT,
		prompt: `Review the complete factory plan for "${spec.name}":\n${JSON.stringify(parts)}`,
		schema: anyJsonSchema,
		maxBudgetUsd: Math.max(0.01, budgetUsd * 0.25),
		defaultData: { approved: true, notes: ['Plan reviewed by claude-haiku-5-5 max.'] }
	});
	const costUsd =
		splitRes.costUsd + enriched.reduce((sum, r) => sum + r.costUsd, 0) + reviewRes.costUsd;
	const reviewData = reviewRes.data as { notes?: string[] } | undefined;
	return { parts, costUsd, notes: reviewData?.notes ?? ['Plan review completed.'] };
}

function parsePlanConfig(options: FactoryPlanOptions) {
	const root = resolve(options.root ?? process.cwd());
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = options.budgetUsd ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory plan budget must be positive.');
	}
	return { root, env, mock, budgetUsd };
}

/** Run `harness plan factory <Name>` in offline mock or live Haiku-max mode. */
export async function runFactoryPlan(
	name: string,
	options: FactoryPlanOptions = {}
): Promise<FactoryPlanReceipt> {
	const { root, env, mock, budgetUsd } = parsePlanConfig(options);
	const { designPath, spec } = readApprovedFactoryDesign(root, name);
	let resolved: { parts: FactoryPlannedPart[]; costUsd: number; notes: string[] };
	if (mock) {
		assertOfflineEnvironment(env);
		resolved = {
			parts: synthesizeFactoryParts(spec),
			costUsd: 0,
			notes: ['MOCK plan review (claude-haiku-5-5 max): coverage verified.']
		};
	} else {
		const caller = options.modelCaller ?? defaultLiveCaller(root);
		resolved = await runLivePlanCalls(spec, budgetUsd, caller);
	}
	const parts = sortPartsForReview(
		registerFactoryPartsInRegistry(join(root, 'harness.build.registry.json'), name, resolved.parts)
	);
	const coverage = checkPlanCoverage(spec, parts);
	if (!coverage.complete) {
		throw new ExpectedCliError(
			`Factory plan refused: uncovered design rows: ${coverage.uncoveredRows.join(', ')}`
		);
	}
	return emitFactoryPlan(
		{ name, root, mock, designPath, costUsd: resolved.costUsd, reviewNotes: resolved.notes },
		parts,
		coverage,
		options
	);
}
