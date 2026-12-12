// @harness-uid u_kw7hf3onif
import type { FactoryJsonRecord } from './factoryBuild.types';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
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
import { createSubFactoryCaller } from './factoryRunCallFactory';
import { runFactoryRunStep } from './factoryRunStep';
import { prepareDesignStep } from '../build-command/designSelfCheckShell';
import { factorySharedInputs } from './factorySharedInputs';
import { verifyPlanScope } from './factoryPlanScopePaths';
import { scopedPlanStep } from './factoryPlanScope';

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

function parseRunConfig(name: string, options: FactoryRunOptions): FactoryRunConfig {
	const root = resolve(options.root ?? process.cwd());
	const mock = options.mock === true;
	if (options.budgetUsd !== undefined && !(options.budgetUsd > 0)) {
		throw new ExpectedCliError('--budget-usd must be positive.');
	}
	const env = options.env ?? process.env;
	if (mock) assertOfflineEnvironment(env);
	const hasLadderCap = Boolean(options.model ?? options.maxModel ?? env.HARNESS_FACTORY_MAX_MODEL);
	const modelLadder = hasLadderCap
		? resolvePlanModelLadder({ model: options.model, maxModel: options.maxModel, env })
		: undefined;
	const spec = readRunSpec(root, name, options.planPath);
	const stepsDir = resolve(root, options.stepsDir ?? `output/built-factories/${name}/steps`);
	return {
		root,
		mock,
		spec,
		stepsDir,
		outDir: resolve(root, options.outDir),
		modelLadder,
		pinnedModel: Boolean(options.model)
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

async function ensureDeclaredSubFactoryRan(
	step: FactoryRunStepSpec,
	stepInput: Record<string, unknown>,
	result: { receipt: FactoryRunStepReceipt; outputs: Record<string, unknown> },
	callFactory: NonNullable<FactoryRunOptions['callFactory']>
): Promise<void> {
	if (result.receipt.status !== 'passed' || step.kind !== 'call-factory' || !step.callFactory)
		return;
	try {
		result.outputs.subFactoryResult = await callFactory({ ...step.callFactory, inputs: stepInput });
	} catch (error) {
		result.receipt = {
			...result.receipt,
			status: 'failed',
			error: error instanceof Error ? error.message : String(error),
			errorCode: (error as { code?: string } | null)?.code
		};
	}
}

function checkGateExit(
	factory: string,
	step: FactoryRunStepSpec,
	result: Awaited<ReturnType<typeof runFactoryRunStep>>
) {
	if (
		factory === 'TestFactory' &&
		step.id === 'gate-exit' &&
		step.outputs?.includes('exitCode') &&
		result.receipt.status === 'passed' &&
		(result.outputs.exitCode !== 0 || result.outputs.gateResult !== 'passed')
	) {
		result.receipt = { ...result.receipt, status: 'failed', error: 'E_TEST_FACTORY_GATE_FAILED' };
	}
}

async function runFlowStep(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext & { scope: ReturnType<typeof verifyPlanScope> },
	step: FactoryRunStepSpec,
	options: FactoryRunOptions
) {
	const loaded = await loadRunStep(cfg.stepsDir, step);
	loaded.fn = scopedPlanStep(ctx.scope, step.id, loaded.fn);
	const sample = prepareDesignStep(cfg.spec.name, cfg.root, step.id, loaded);
	const rawCaller = options.callFactory ?? createSubFactoryCaller(cfg, ctx, options, runFactory);
	let subFactoryCalled = false;
	const callFactory: typeof rawCaller = async (req) => {
		subFactoryCalled = true;
		return rawCaller(req);
	};
	const stepInput = factoryStepInput(ctx.bag, step, ctx.receipts);
	const first = cfg.modelLadder?.[0];
	const result = await runFactoryRunStep({
		loaded: { ...loaded, model: options.fixture?.[step.id] ?? loaded.model },
		deps: {
			step,
			mock: cfg.mock,
			tally: ctx.tally,
			ladder: options.ladderFixture?.[step.id],
			modelLadder: cfg.modelLadder,
			pinnedModel: cfg.pinnedModel,
			outsideAdapter: ctx.outsideAdapter,
			testActions: options.testActions,
			callFactory,
			paidModel: paidStepModel(ctx.paid, step, first, sample),
			paidModelForRung: (rung) => paidStepModel(ctx.paid, step, rung ?? first, sample)
		},
		input: stepInput,
		sleep: ctx.sleep
	});
	if (!subFactoryCalled) await ensureDeclaredSubFactoryRan(step, stepInput, result, callFactory);
	checkGateExit(cfg.spec.name, step, result);
	ctx.receipts.push(result.receipt);
	mergeStepOutputs(ctx.bag, result.outputs);
	options.onStepOutput?.(step.id, result.outputs);
	return result.receipt.status === 'failed' && step.failurePolicy !== 'continue';
}

/** Run one factory flow's built steps in order and write `<out>/run-receipt.json`. */
export async function runFactory(name: string, options: FactoryRunOptions) {
	const cfg = parseRunConfig(name, options);
	const flow = pickFlow(cfg.spec, options.flow);
	const scope = verifyPlanScope(name, options.applicationRoot ?? cfg.root, options.inputs);
	const ctx = { ...runContext(cfg, options), scope };
	let stoppedAt: string | undefined;
	for (const id of flow.steps) {
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow.name} names unknown step ${id}.`);
		if (stoppedAt) ctx.receipts.push(skipped(id, `not run: ${stoppedAt} stopped the run`));
		else if (await runFlowStep(cfg, ctx, step, options)) stoppedAt = id;
	}
	for (const step of cfg.spec.steps.filter((s) => !flow.steps.includes(s.id))) {
		ctx.receipts.push(skipped(step.id, `not in flow ${flow.name}`));
	}
	const parts = { name, flow: flow.name, stoppedAt, receipts: ctx.receipts, tally: ctx.tally };
	return writeRunReceipt(cfg, parts);
}

function writeRunReceipt(cfg: FactoryRunConfig, parts: FactoryRunReceiptParts) {
	mkdirSync(cfg.outDir, { recursive: true });
	const receiptPath = join(cfg.outDir, 'run-receipt.json');
	const failed = parts.stoppedAt ?? parts.receipts.find((r) => r.status === 'failed')?.stepId;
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
		actions: parts.tally.actions,
		receiptPath
	};
	writeFileSync(receiptPath, `${JSON.stringify(receipt, null, '\t')}\n`);
	return receipt;
}
