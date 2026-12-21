import { join, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type { FactoryRunOptions, FactoryRunStepReceipt, FactoryRunTally } from './factoryRun.types';
import { hostOutsideAdapter, mockHostGuard } from './factoryRunAdapters';
import { readRunSpec } from './factoryRunLoad';
import { liveModelCaller, mockPaidCallGuard, runLedger } from './factoryRunModel';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { factorySharedInputs } from './factorySharedInputs';

export function parseRunConfig(name: string, options: FactoryRunOptions): FactoryRunConfig {
	const root = resolve(options.root ?? process.cwd());
	const mock = options.mock === true;
	if (options.budgetUsd !== undefined && !(options.budgetUsd > 0))
		throw new ExpectedCliError('--budget-usd must be positive.');
	const env = options.env ?? process.env;
	if (mock) assertOfflineEnvironment(env);
	const hasLadderCap = Boolean(options.model ?? options.maxModel ?? env.HARNESS_FACTORY_MAX_MODEL);
	const modelLadder = hasLadderCap
		? resolvePlanModelLadder({ model: options.model, maxModel: options.maxModel, env })
		: undefined;
	const spec = readRunSpec(root, name, options.planPath);
	const stepsDir = resolve(root, options.stepsDir ?? join('output/built-factories', name, 'steps'));
	const outDir = resolve(root, options.outDir);
	return { root, mock, spec, stepsDir, outDir, modelLadder, pinnedModel: Boolean(options.model) };
}

export function skippedStepReceipt(stepId: string, error?: string): FactoryRunStepReceipt {
	return { stepId, status: 'skipped', attempts: 0, costUsd: 0, outputs: [], error };
}

function runHost(cfg: FactoryRunConfig, options: FactoryRunOptions) {
	if (cfg.mock && !options.testActions) return mockHostGuard;
	return options.outsideAdapter ?? hostOutsideAdapter(cfg.root, cfg.outDir);
}

/**
 * Mock swaps every paid or host path for a guard that throws; live uses the given or default ones.
 * Steps always get `budget`: --budget-usd, else the factory's budget.maxRunUsd.
 */
export function runContext(cfg: FactoryRunConfig, options: FactoryRunOptions): FactoryRunContext {
	const tally: FactoryRunTally = { costUsd: 0, paidCalls: 0, modelCalls: 0, actions: [] };
	const live = options.modelCaller ?? liveModelCaller(cfg.root, options.museAdapter);
	const paid: FactoryPaidModelContext = {
		spec: cfg.spec,
		ledger: runLedger(cfg.spec, options.budgetUsd),
		caller: cfg.mock ? mockPaidCallGuard : live,
		tally,
		testBudgetUsd: options.testActions ? options.budgetUsd : undefined
	};
	const host = runHost(cfg, options);
	const usd = options.budgetUsd ?? cfg.spec.budget?.maxRunUsd;
	const budget = usd === undefined ? {} : { budget: usd };
	return {
		tally,
		paid,
		outsideAdapter: host,
		bag: { ...factorySharedInputs(), ...budget, ...options.inputs, mock: cfg.mock },
		receipts: [],
		sleep: options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)))
	};
}
