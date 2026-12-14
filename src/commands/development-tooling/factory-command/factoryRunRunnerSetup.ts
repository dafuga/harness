import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { readReceiptWithCorrection } from './factoryRunReceiptRead';
import type {
	FactoryRunModelHistoryEntry,
	FactoryRunOptions,
	FactoryRunReceipt,
	FactoryRunStepReceipt,
	FactoryRunStepSpec,
	FactoryRunTally
} from './factoryRun.types';
import { isMuseModel } from './factoryRunMuse';
import { hostOutsideAdapter, mockHostGuard } from './factoryRunAdapters';
import { parseDisabledProviders, summarizeTargetCounts } from './factoryRunFallback';
import { readRunSpec } from './factoryRunLoad';
import { liveModelCaller, mockPaidCallGuard, runLedger } from './factoryRunModel';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import type {
	FactoryRunConfig,
	FactoryRunContext,
	FactoryRunReceiptParts
} from './factoryRunRunner.types';
import { tokenReport } from './factoryRunUsage';
import { factorySharedInputs } from './factorySharedInputs';

/**
 * A step's input: the run inputs merged with every earlier step's outputs (later outputs win),
 * plus `step-receipts` (the receipts so far). A declared input `a|b|c` gets the first present one.
 * @pure
 */
export function factoryStepInput(
	bag: FactoryJsonRecord,
	step: FactoryRunStepSpec,
	receipts: FactoryRunStepReceipt[]
): FactoryJsonRecord {
	const input: Record<string, unknown> = { ...bag, 'step-receipts': receipts };
	const declaredInputs = step.inputs ?? [];
	const declaresMock = declaredInputs.some((name) => name.split('|').includes('mock'));
	if (!declaresMock) delete input.mock;
	for (const name of declaredInputs) {
		if (!name.includes('|') || input[name] !== undefined) continue;
		const first = name.split('|').find((alt) => input[alt] !== undefined);
		if (first) input[name] = input[first];
	}
	return input;
}

const nonEmpty = (value?: string) => (value && value.length > 0 ? value : undefined);

const CLI_OWNED_FACTORIES = new Set([
	'UIBuildFactory',
	'BuildFactory',
	'TestFactory',
	'ModuleUnitTestFactory',
	'UIPlanFactory',
	'PlanFactory',
	'DesignFactory'
]);
const CLI_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export function resolveFactoryStepsDir(root: string, name: string, explicitStepsDir?: string): string {
	if (explicitStepsDir) return resolve(root, explicitStepsDir);
	if (CLI_OWNED_FACTORIES.has(name)) {
		const cliSteps = join(CLI_REPO_ROOT, 'output', 'built-factories', name, 'steps');
		if (existsSync(cliSteps)) return cliSteps;
	}
	return resolve(root, join('output', 'built-factories', name, 'steps'));
}

export function parseRunConfig(name: string, options: FactoryRunOptions): FactoryRunConfig {
	const root = resolve(options.root ?? process.cwd());
	const mock = options.mock === true;
	if (options.budgetUsd !== undefined && !(options.budgetUsd > 0)) {
		throw new ExpectedCliError('--budget-usd must be positive.');
	}
	const env = options.env ?? process.env;
	if (mock) assertOfflineEnvironment(env);
	const maxModel = nonEmpty((options.maxModel ?? env.HARNESS_FACTORY_MAX_MODEL)?.trim());
	const modelReason = nonEmpty((options.modelReason ?? env.HARNESS_MODEL_REASON)?.trim());
	const disabledProviders = parseDisabledProviders(options.disabledProviders, env);
	const modelLadder =
		!options.model && !maxModel
			? undefined
			: resolvePlanModelLadder({ model: options.model, maxModel: options.maxModel, env, disabledProviders });
	const selectedModel = nonEmpty(options.model?.trim()) ?? modelLadder?.[0]?.model;
	if (name === 'UIBuildFactory' && !mock && options.model && !isMuseModel(options.model.trim().split(':')[0]) && !modelReason) {
		throw new ExpectedCliError(
			`Non-Ember model "${options.model}" for UIBuildFactory requires --model-reason <reason> (or HARNESS_MODEL_REASON).`
		);
	}
	return {
		root,
		mock,
		spec: readRunSpec(root, name, options.planPath),
		stepsDir: resolveFactoryStepsDir(root, name, options.stepsDir),
		outDir: resolve(root, options.outDir),
		...(selectedModel ? { model: selectedModel } : {}),
		...(modelReason ? { modelReason } : {}),
		modelLadder,
		pinnedModel: Boolean(options.model),
		maxModel,
		disabledProviders,
		env
	};
}

export function skippedStep(stepId: string, error?: string): FactoryRunStepReceipt {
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
	const usd = options.budgetUsd ?? cfg.spec.budget?.maxRunUsd;
	const budget = usd === undefined ? {} : { budget: usd };
	return {
		tally,
		paid,
		outsideAdapter: runHost(cfg, options),
		bag: { ...factorySharedInputs(), ...budget, ...options.inputs, mock: cfg.mock },
		receipts: [],
		sleep: options.sleep ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)))
	};
}

/** Merge step outputs into the run bag, aliasing `<name>: <description>` keys to `<name>`. */
export function mergeStepOutputs(bag: FactoryJsonRecord, outputs: FactoryJsonRecord): void {
	Object.assign(bag, outputs);
	for (const [key, value] of Object.entries(outputs)) {
		const colon = key.indexOf(': ');
		if (colon <= 0) continue;
		const alias = key.slice(0, colon).trim();
		if (alias && !(alias in outputs)) bag[alias] = value;
	}
}

export type CoordinatorFindingsMeta = { file: string; text: string; sha256: string };

export function loadCoordinatorFindingsMeta(findingsFile?: string): CoordinatorFindingsMeta | undefined {
	if (!findingsFile) return undefined;
	if (!existsSync(findingsFile)) {
		throw new ExpectedCliError(`Findings file not found: ${findingsFile}`);
	}
	const text = readFileSync(findingsFile, 'utf8').trim();
	if (!text) throw new ExpectedCliError(`Findings file is empty: ${findingsFile}`);
	if (Buffer.byteLength(text, 'utf8') > 64 * 1024) {
		throw new ExpectedCliError(`Findings file exceeds 64 KiB limit: ${findingsFile}`);
	}
	return {
		file: basename(findingsFile),
		text,
		sha256: createHash('sha256').update(text, 'utf8').digest('hex')
	};
}

export function loadCoordinatorFindings(findingsFile?: string): string | undefined {
	return loadCoordinatorFindingsMeta(findingsFile)?.text;
}

export function buildModelHistory(
	baseCfg: FactoryRunConfig,
	savedBag?: Record<string, unknown>,
	resumed = false
): FactoryRunModelHistoryEntry[] {
	let prior: FactoryRunModelHistoryEntry[] = [];
	if (resumed && Array.isArray(savedBag?.__modelHistory)) {
		prior = (savedBag.__modelHistory as FactoryRunModelHistoryEntry[]).filter((e) => e && typeof e.model === 'string' && e.model.length > 0);
	} else if (resumed && existsSync(join(baseCfg.outDir, 'run-receipt.json'))) {
		try {
			const rec = readReceiptWithCorrection<Partial<FactoryRunReceipt>>(join(baseCfg.outDir, 'run-receipt.json'));
			if (Array.isArray(rec.modelHistory) && rec.modelHistory.length > 0) prior = rec.modelHistory;
			else if (typeof rec.model === 'string' && rec.model) prior = [{ model: rec.model, ...(rec.modelReason ? { reason: rec.modelReason } : {}) }];
		} catch { /* ignore */ }
	}
	const current: FactoryRunModelHistoryEntry | undefined = baseCfg.model
		? { model: baseCfg.model, ...(baseCfg.modelReason ? { reason: baseCfg.modelReason } : {}), ...(resumed ? { resumed: true } : {}) }
		: undefined;
	return current ? [...prior, current] : prior;
}

export function writeRunReceipt(cfg: FactoryRunConfig, parts: FactoryRunReceiptParts): FactoryRunReceipt {
	mkdirSync(cfg.outDir, { recursive: true });
	const receiptPath = join(cfg.outDir, 'run-receipt.json');
	const latestByStep = new Map<string, FactoryRunStepReceipt>();
	for (const r of parts.receipts) latestByStep.set(r.stepId, r);
	const commandFault = [...latestByStep.values()].find((r) => r.status === 'command fault')?.stepId;
	const failed = parts.stoppedAt ?? commandFault ?? [...latestByStep.values()].find((r) => r.status === 'failed')?.stepId;
	const receipt: FactoryRunReceipt = {
		name: parts.name,
		flow: parts.flow,
		mode: cfg.mock ? 'mock' : 'live',
		status: commandFault ? 'command fault' : failed ? 'failed' : 'passed',
		stoppedAt: parts.stoppedAt,
		...(cfg.model ? { model: cfg.model } : {}),
		...(cfg.modelReason ? { modelReason: cfg.modelReason } : {}),
		...(cfg.modelHistory?.length ? { modelHistory: cfg.modelHistory } : {}),
		steps: parts.receipts,
		costUsd: parts.tally.costUsd,
		paidCalls: parts.tally.paidCalls,
		modelCalls: parts.tally.modelCalls,
		tokenUsage: tokenReport(parts.tally.tokenCalls),
		...(parts.tally.uiWiring ? { uiWiring: parts.tally.uiWiring } : {}),
		...(parts.tally.reusedComponents?.length ? { reusedComponents: parts.tally.reusedComponents } : {}),
		...(parts.tally.visualRepairRounds?.length ? { visualRepairRounds: parts.tally.visualRepairRounds } : {}),
		...(parts.tally.resumed ? { resumed: parts.tally.resumed } : {}),
		...(parts.tally.findingsFile ? { findingsFile: parts.tally.findingsFile } : {}),
		...(parts.tally.findingsFile ? { findingsInPrompts: parts.tally.findingsInPrompts ?? [] } : {}),
		...(parts.tally.callersToBeUpdated?.length ? { callersToBeUpdated: parts.tally.callersToBeUpdated } : {}),
		...(parts.tally.lockedBuildingBlocks?.length ? { lockedBuildingBlocks: parts.tally.lockedBuildingBlocks } : {}),
		...(parts.tally.rebuildAffectedCards ? { rebuildAffectedCards: parts.tally.rebuildAffectedCards } : {}),
		...(parts.tally.codePartBase ? { codePartBase: parts.tally.codePartBase } : {}),
		...(parts.tally.normalized?.length ? { normalized: parts.tally.normalized } : {}),
		actions: parts.tally.actions,
		...summarizeTargetCounts(parts.receipts),
		receiptPath
	};
	writeFileSync(receiptPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
