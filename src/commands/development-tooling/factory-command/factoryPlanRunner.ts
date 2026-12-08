// @harness-uid u_kw7hf3onif
import { join, resolve } from 'node:path';
import { structuredDesignCall } from '../../../adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { factoryAiModelConfig } from '../../../configs/agents-providers/factoryAiModelConfig';
import { ExpectedCliError } from '../../../core/errors';
import {
	createFakeAskNotifier,
	createTrackerAskNotifier
} from '../../../services/planning-collaboration/factory-review-service/commitAndAsk';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryPlanModelCaller,
	FactoryPlanOptions,
	FactoryPlanRunResult
} from './factoryPlan.types';
import { commitAndAskFactoryPlan, readApprovedFactoryDesign } from './factoryPlanApproval';
import { createMockPlanCaller, writePartContracts } from './factoryPlanContracts';
import { checkPlanCoverage } from './factoryPlanCoverage';
import { registerFactoryPartsInRegistry } from './factoryPlanRegistry';
import { planSharedModules } from './factoryPlanShared';
import { synthesizeFactoryParts } from './factoryPlanSynthesis';
import { emitFactoryPlan, sortPartsForReview } from './factoryPlanTable';

export const FACTORY_PLAN_MODEL = factoryAiModelConfig.model;
export const FACTORY_PLAN_EFFORT = factoryAiModelConfig.effort;

export { checkPlanCoverage, compareFactoryPlanApproval } from './factoryPlanCoverage';
export { registerFactoryPartsInRegistry } from './factoryPlanRegistry';
export { partContractReply } from './factoryPlanContracts';
export {
	approveFactoryPlan,
	readApprovedFactoryDesign,
	readApprovedFactoryPlan
} from './factoryPlanApproval';

function defaultLiveCaller(cwd: string): FactoryPlanModelCaller {
	return async (request) => {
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

function parsePlanConfig(options: FactoryPlanOptions) {
	const root = resolve(options.root ?? process.cwd());
	const env = options.env ?? process.env;
	const mock = options.mock === true || env.HARNESS_BUILD_MOCK === '1';
	const budgetUsd = options.budgetUsd ?? 2;
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
		throw new ExpectedCliError('Factory plan budget must be positive.');
	}
	if (mock) assertOfflineEnvironment(env);
	return { root, mock, budgetUsd };
}

/** Run `harness plan factory <Name>`: approved design, parts, Sonnet contracts, table, commit and ask. */
export async function runFactoryPlan(
	name: string,
	options: FactoryPlanOptions = {}
): Promise<FactoryPlanRunResult> {
	const { root, mock, budgetUsd } = parsePlanConfig(options);
	const { designPath, spec } = readApprovedFactoryDesign(root, name);
	const baseParts = synthesizeFactoryParts(spec);
	const written = await writePartContracts(spec, baseParts, {
		budgetUsd,
		paid: !mock,
		caller: mock
			? createMockPlanCaller(baseParts)
			: (options.modelCaller ?? defaultLiveCaller(root))
	});
	const parts = sortPartsForReview(
		registerFactoryPartsInRegistry(join(root, 'harness.build.registry.json'), name, written.parts)
	);
	const coverage = checkPlanCoverage(spec, parts);
	if (!coverage.complete) {
		throw new ExpectedCliError(
			`Factory plan refused: uncovered design rows: ${coverage.uncoveredRows.join(', ')}`
		);
	}
	const receipt = await emitFactoryPlan(
		{
			name,
			root,
			mock,
			designPath,
			costUsd: written.costUsd,
			modelCalls: written.modelCalls,
			sharedModules: planSharedModules(spec)
		},
		parts,
		coverage,
		options
	);
	const notifier =
		options.notifier ?? (mock ? createFakeAskNotifier() : createTrackerAskNotifier());
	const ask = await commitAndAskFactoryPlan(receipt, {
		root,
		outDir: options.outDir,
		item: options.item,
		notifier
	});
	return { ...receipt, ask };
}
