// @harness-uid u_kw7hf3onif
import { wireStep } from './uiWiringRun';
import { tokenReport } from './factoryRunUsage';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryRunOptions,
	FactoryRunReceipt,
	FactoryRunStepReceipt,
	FactoryRunStepSpec,
	FactoryRunTally
} from './factoryRun.types';
import { hostOutsideAdapter, mockHostGuard } from './factoryRunAdapters';
import { loadRunStep, pickFlow, readRunSpec } from './factoryRunLoad';
import { liveModelCaller, mockPaidCallGuard, paidStepModel, runLedger } from './factoryRunModel';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import type {
	FactoryRunConfig,
	FactoryRunContext,
	FactoryRunReceiptParts
} from './factoryRunRunner.types';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { finishFactoryCalls, stepFactoryCalls } from './factoryRunCallFactory';
import { parseDisabledProviders, summarizeTargetCounts } from './factoryRunFallback';
import {
	clearLimitResumeState,
	isLimitStepFailure,
	isResumableStepFailure,
	loadLimitResumeState,
	resumeOutputDir,
	saveLimitResumeState
} from './factoryRunResume';
import { runFactoryRunStep } from './factoryRunStep';
import { prepareDesignStep } from '../build-command/designSelfCheckShell';
import { factorySharedInputs } from './factorySharedInputs';
import { isVisualRepairTriggerStep, runUiVisualRepairLoop } from './factoryRunUiRepairLoop';
import {
	clearPendingTrackerUnavailable,
	consumePendingTrackerUnavailable
} from './factoryRunTrackerRetry';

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

function resolveRunModelLadder(
	options: FactoryRunOptions,
	maxModel: string | undefined,
	env: Record<string, string | undefined>,
	disabledProviders: ReadonlySet<string>
) {
	if (!options.model && !maxModel) return undefined;
	return resolvePlanModelLadder({
		model: options.model,
		maxModel: options.maxModel,
		env,
		disabledProviders
	});
}

const CLI_RUNNER_FACTORIES = new Set([
	'UIBuildFactory',
	'BuildFactory',
	'UIPlanFactory',
	'PlanFactory'
]);
const CLI_FALLBACK_FACTORIES = new Set([
	'TestFactory',
	'ModuleUnitTestFactory',
	'DesignFactory'
]);
const CLI_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

export function resolveFactoryStepsDir(root: string, name: string, explicitStepsDir?: string): string {
	if (explicitStepsDir) return resolve(root, explicitStepsDir);
	const localSteps = resolve(root, join('output', 'built-factories', name, 'steps'));
	if (CLI_RUNNER_FACTORIES.has(name)) {
		const cliSteps = join(CLI_REPO_ROOT, 'output', 'built-factories', name, 'steps');
		if (existsSync(cliSteps)) return cliSteps;
	}
	if (existsSync(localSteps)) return localSteps;
	if (CLI_FALLBACK_FACTORIES.has(name)) {
		const cliSteps = join(CLI_REPO_ROOT, 'output', 'built-factories', name, 'steps');
		if (existsSync(cliSteps)) return cliSteps;
	}
	return localSteps;
}

function parseRunConfig(name: string, options: FactoryRunOptions): FactoryRunConfig {
	const root = resolve(options.root ?? process.cwd());
	const mock = options.mock === true;
	if (options.budgetUsd !== undefined && !(options.budgetUsd > 0)) {
		throw new ExpectedCliError('--budget-usd must be positive.');
	}
	const env = options.env ?? process.env;
	if (mock) assertOfflineEnvironment(env);
	const maxModel = nonEmpty((options.maxModel ?? env.HARNESS_FACTORY_MAX_MODEL)?.trim());
	const disabledProviders = parseDisabledProviders(options.disabledProviders, env);
	const modelLadder = resolveRunModelLadder(options, maxModel, env, disabledProviders);
	const spec = readRunSpec(root, name, options.planPath);
	const stepsDir = resolveFactoryStepsDir(root, name, options.stepsDir);
	return {
		root,
		mock,
		spec,
		stepsDir,
		outDir: resolve(root, options.outDir),
		modelLadder,
		pinnedModel: Boolean(options.model),
		maxModel,
		disabledProviders,
		env
	};
}

function skipped(stepId: string, error?: string): FactoryRunStepReceipt {
	return { stepId, status: 'skipped', attempts: 0, costUsd: 0, outputs: [], error };
}

/**
 * Mock swaps every paid or host path for a guard that throws; live uses the given or default ones.
 * Steps always get `budget`: --budget-usd, else the factory's budget.maxRunUsd.
 */
function runContext(cfg: FactoryRunConfig, options: FactoryRunOptions): FactoryRunContext {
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

function runHost(cfg: FactoryRunConfig, options: FactoryRunOptions) {
	if (cfg.mock && !options.testActions) return mockHostGuard;
	return options.outsideAdapter ?? hostOutsideAdapter(cfg.root, cfg.outDir);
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

function checkGateExit(
	factory: string,
	step: FactoryRunStepSpec,
	result: Awaited<ReturnType<typeof runFactoryRunStep>>
) {
	if (factory !== 'TestFactory' || step.id !== 'gate-exit' || !step.outputs?.includes('exitCode')) {
		return;
	}
	if (result.receipt.status !== 'passed') return;
	if (result.outputs.exitCode === 0 && result.outputs.gateResult === 'passed') return;
	result.receipt = { ...result.receipt, status: 'failed', error: 'E_TEST_FACTORY_GATE_FAILED' };
}

async function runFlowStep(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	step: FactoryRunStepSpec,
	options: FactoryRunOptions
) {
	const loaded = await loadRunStep(cfg.stepsDir, step).then(wireStep(cfg, ctx, options, step.id));
	const sample = prepareDesignStep(cfg.spec.name, cfg.root, step.id, loaded);
	const calls = stepFactoryCalls(cfg, ctx, options, runFactory);
	const stepInput = factoryStepInput(ctx.bag, step, ctx.receipts);
	const first = cfg.modelLadder?.[0];
	clearPendingTrackerUnavailable();
	const result = await runFactoryRunStep({
		loaded: { ...loaded, model: options.fixture?.[step.id] ?? loaded.model },
		deps: {
			step,
			mock: cfg.mock,
			tally: ctx.tally,
			ladder: options.ladderFixture?.[step.id],
			modelLadder: cfg.modelLadder,
			factoryName: cfg.spec.name,
			pinnedModel: cfg.pinnedModel,
			maxModel: cfg.maxModel,
			disabledProviders: cfg.disabledProviders,
			env: cfg.env,
			geminiQuotaCheck: options.geminiQuotaCheck,
			outsideAdapter: calls.outsideAdapter,
			testActions: options.testActions,
			callFactory: calls.callFactory,
			paidModel: paidStepModel(ctx.paid, step, first, sample),
			paidModelForRung: (rung) => paidStepModel(ctx.paid, step, rung ?? first, sample)
		},
		input: stepInput,
		sleep: ctx.sleep
	});
	const trackerDown = consumePendingTrackerUnavailable();
	if (trackerDown && result.receipt.status === 'failed') {
		result.receipt = { ...result.receipt, error: trackerDown.message };
	}
	await finishFactoryCalls(calls, step, stepInput, result);
	checkGateExit(cfg.spec.name, step, result);
	ctx.receipts.push(result.receipt);
	mergeStepOutputs(ctx.bag, result.outputs);
	options.onStepOutput?.(step.id, result.outputs);
	return result.receipt.status === 'failed' && step.failurePolicy !== 'continue';
}

function loadCoordinatorFindings(findingsFile?: string): string | undefined {
	if (!findingsFile) return undefined;
	if (!existsSync(findingsFile)) {
		throw new ExpectedCliError(`Findings file not found: ${findingsFile}`);
	}
	const text = readFileSync(findingsFile, 'utf8').trim();
	if (!text) throw new ExpectedCliError(`Findings file is empty: ${findingsFile}`);
	return text;
}

/** Run one factory flow's built steps in order and write `<out>/run-receipt.json`. */
export async function runFactory(name: string, options: FactoryRunOptions) {
	const baseCfg = parseRunConfig(name, options);
	const flow = pickFlow(baseCfg.spec, options.flow);
	const coordinatorFindings = loadCoordinatorFindings(options.findingsFile);
	const saved =
		options.resume === true
			? loadLimitResumeState(baseCfg.outDir, name, flow.name, flow.steps, options.inputs, {
					resumeFrom: options.resumeFrom,
					coordinatorFindings
				})
			: undefined;
	const cfg = saved ? { ...baseCfg, outDir: resumeOutputDir(baseCfg.outDir) } : baseCfg;
	const ctx = runContext(cfg, options);
	let startIndex = 0;
	if (saved) {
		startIndex = flow.steps.indexOf(saved.stoppedAt);
		Object.assign(ctx.bag, saved.bag, options.inputs);
		ctx.receipts.push(...saved.receipts);
		if (Array.isArray(saved.bag.reusedComponents) && saved.bag.reusedComponents.length) {
			ctx.tally.reusedComponents = saved.bag.reusedComponents as typeof ctx.tally.reusedComponents;
		}
		let newCommit: string | undefined;
		try {
			newCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: cfg.root, encoding: 'utf8' }).trim();
		} catch {
			/* best effort */
		}
		ctx.tally.resumed = {
			fromStep: saved.stoppedAt,
			reason: saved.resumeReason ?? `resumed from ${saved.stoppedAt}`,
			...(coordinatorFindings ? { coordinatorReview: coordinatorFindings } : {}),
			...(saved.oldCommit ? { oldCommit: saved.oldCommit } : {}),
			...(newCommit ? { newCommit } : {}),
			...(saved.hashes ? { verifiedHashes: saved.hashes } : {})
		};
	}
	let stoppedAt: string | undefined;
	if (saved?.needsFreshModuleTests && flow.steps.includes('run-module-unit-tests')) {
		const modStep = cfg.spec.steps.find((s) => s.id === 'run-module-unit-tests');
		if (modStep) {
			for (let r = ctx.receipts.length - 1; r >= 0; r -= 1) {
				if (ctx.receipts[r].stepId === 'run-module-unit-tests') ctx.receipts.splice(r, 1);
			}
			const modFailed = await runFlowStep(cfg, ctx, modStep, options);
			if (modFailed) stoppedAt = 'run-module-unit-tests';
		}
	}
	let coordinatorReviewPending = Boolean(coordinatorFindings);
	for (let i = startIndex; i < flow.steps.length; i += 1) {
		const id = flow.steps[i];
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow.name} names unknown step ${id}.`);
		if (stoppedAt) ctx.receipts.push(skipped(id, `not run: ${stoppedAt} stopped the run`));
		else {
			const stepFailed = await runFlowStep(cfg, ctx, step, options);
			const lastReceipt = ctx.receipts[ctx.receipts.length - 1];
			const needsCoordinatorRepair =
				!stepFailed &&
				coordinatorReviewPending &&
				cfg.spec.name === 'UIBuildFactory' &&
				!cfg.mock &&
				id === 'test-part-and-eye-review';
			if (stepFailed || needsCoordinatorRepair) {
				if (
					cfg.spec.name === 'UIBuildFactory' &&
					!cfg.mock &&
					isVisualRepairTriggerStep(id) &&
					!isLimitStepFailure(lastReceipt)
				) {
					const baseError = stepFailed ? (lastReceipt?.error ?? `${id} failed`) : '';
					const initialError =
						coordinatorReviewPending && coordinatorFindings
							? baseError
								? `Coordinator review:\n${coordinatorFindings}\n\nFresh ${id} findings:\n${baseError}`
								: `Coordinator review:\n${coordinatorFindings}`
							: baseError;
					coordinatorReviewPending = false;
					const loopRes = await runUiVisualRepairLoop({
						triggerStep: id,
						initialError,
						...(coordinatorFindings ? { coordinatorFindings } : {}),
						bag: ctx.bag,
						runStep: async (stepId) => {
							const targetStep = cfg.spec.steps.find((s) => s.id === stepId);
							if (!targetStep) return { failed: true, error: `Unknown step ${stepId}` };
							const visualBrief = ctx.bag._uiVisualRepair as { preferFallbackModel?: boolean } | undefined;
							const canTakeoverHydrogen =
								stepId === 'code-part' &&
								visualBrief?.preferFallbackModel === true &&
								cfg.modelLadder?.[0]?.model === 'muse-ember-1.1' &&
								(cfg.maxModel === 'gemini-4-hydrogen' ||
									cfg.modelLadder.some((r) => r.model === 'gemini-4-hydrogen'));
							const stepCfg = canTakeoverHydrogen
								? {
										...cfg,
										modelLadder: [{ model: 'gemini-4-hydrogen' as const, effort: 'high' as const }],
										pinnedModel: false
									}
								: cfg;
							const repairFailed = await runFlowStep(stepCfg, ctx, targetStep, options);
							const rec = ctx.receipts[ctx.receipts.length - 1];
							return { failed: repairFailed, error: rec?.error };
						}
					});
					if (loopRes.rounds.length) {
						ctx.tally.visualRepairRounds = [
							...(ctx.tally.visualRepairRounds ?? []),
							...loopRes.rounds
						];
					}
					if (!loopRes.recovered) stoppedAt = id;
				} else if (stepFailed) {
					stoppedAt = id;
				}
			}
		}
	}
	for (const step of cfg.spec.steps.filter((s) => !flow.steps.includes(s.id))) {
		ctx.receipts.push(skipped(step.id, `not in flow ${flow.name}`));
	}
	const stoppedReceipt = stoppedAt
		? [...ctx.receipts].reverse().find((r) => r.stepId === stoppedAt)
		: undefined;
	if (stoppedAt && isResumableStepFailure(name, stoppedReceipt)) {
		const priorReceipts = ctx.receipts.filter(
			(r) => r.status === 'passed' && flow.steps.indexOf(r.stepId) < flow.steps.indexOf(stoppedAt!)
		);
		saveLimitResumeState(cfg.outDir, {
			name,
			flow: flow.name,
			stoppedAt,
			failedReceipt: stoppedReceipt!,
			priorReceipts,
			bag: ctx.bag
		});
	} else {
		clearLimitResumeState(cfg.outDir);
	}
	const parts = { name, flow: flow.name, stoppedAt, receipts: ctx.receipts, tally: ctx.tally };
	return writeRunReceipt(cfg, parts);
}

function writeRunReceipt(cfg: FactoryRunConfig, parts: FactoryRunReceiptParts) {
	mkdirSync(cfg.outDir, { recursive: true });
	const receiptPath = join(cfg.outDir, 'run-receipt.json');
	const latestByStep = new Map<string, FactoryRunStepReceipt>();
	for (const r of parts.receipts) latestByStep.set(r.stepId, r);
	const failed = parts.stoppedAt ?? [...latestByStep.values()].find((r) => r.status === 'failed')?.stepId;
	const receipt: FactoryRunReceipt = {
		name: parts.name,
		flow: parts.flow,
		mode: cfg.mock ? 'mock' : 'live',
		status: failed ? 'failed' : 'passed',
		stoppedAt: parts.stoppedAt,
		steps: parts.receipts,
		costUsd: parts.tally.costUsd,
		paidCalls: parts.tally.paidCalls,
		modelCalls: parts.tally.modelCalls,
		tokenUsage: tokenReport(parts.tally.tokenCalls),
		...(parts.tally.uiWiring ? { uiWiring: parts.tally.uiWiring } : {}),
		...(parts.tally.reusedComponents?.length ? { reusedComponents: parts.tally.reusedComponents } : {}),
		...(parts.tally.visualRepairRounds?.length ? { visualRepairRounds: parts.tally.visualRepairRounds } : {}),
		...(parts.tally.resumed ? { resumed: parts.tally.resumed } : {}),
		actions: parts.tally.actions,
		...summarizeTargetCounts(parts.receipts),
		receiptPath
	};
	writeFileSync(receiptPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
