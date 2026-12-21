// @harness-uid u_kw7hf3onif
import { bindBenchmarkStep, recordFactoryStepTiming } from './factoryRunUiBenchmark';
import { buildStepAdapter } from './factoryRunUiBuildPush';
import { ensureInitialLiveBuildReceipt } from './uiInitialBuildReceipt';
import { wireStep } from './uiWiringRun';
import { writeRunReceipt } from './factoryRunReceipt';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { join, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { assertOfflineEnvironment } from '../build-command/buildStages';
import type {
	FactoryOutsideAdapter,
	FactoryRunOptions,
	FactoryRunStepReceipt,
	FactoryRunStepSpec,
	FactoryRunTally
} from './factoryRun.types';
import { hostOutsideAdapter, mockHostGuard } from './factoryRunAdapters';
import { loadRunStep, pickFlow, readRunSpec } from './factoryRunLoad';
import { liveModelCaller, mockPaidCallGuard, paidStepModel, runLedger } from './factoryRunModel';
import type { FactoryPaidModelContext } from './factoryRunModel.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { resolvePlanModelLadder } from './factoryPlanContracts';
import { finishFactoryCalls, stepFactoryCalls } from './factoryRunCallFactory';
import { runFactoryRunStep } from './factoryRunStep';
import { prepareDesignStep, runWithDesignRecheck } from '../build-command/designSelfCheckShell';
import { maybeRunBuildDesignMatch } from './factoryRunUiDesignMatchHook';
import { factorySharedInputs, factoryStepInput } from './factorySharedInputs';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';

export { factoryStepInput };

function parseRunConfig(name: string, options: FactoryRunOptions): FactoryRunConfig {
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

// Compare the step's part with the run's original bytes and prepared evidence.
function moduleHost(host: FactoryOutsideAdapter, bag: FactoryJsonRecord): FactoryOutsideAdapter {
	return (family, action, request) => {
		if (family !== 'module-tests' || action !== 'invoke') return host(family, action, request);
		return host(family, action, {
			...request,
			'ui-part-code': bag['ui-part-code'],
			'prepared-targets': bag['prepared-targets'],
			'judge-rows': bag['judge-rows'],
			planSha256: bag.planSha256
		});
	};
}

function stepModelSelection(cfg: FactoryRunConfig, lockedRung?: FactoryAiLadderRung) {
	return {
		modelLadder: lockedRung ? [lockedRung] : cfg.modelLadder,
		pinnedModel: Boolean(lockedRung) || cfg.pinnedModel
	};
}

async function runFlowStep(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	step: FactoryRunStepSpec,
	options: FactoryRunOptions & { lockedRung?: FactoryAiLadderRung }
) {
	const loaded = await loadRunStep(cfg.stepsDir, step).then(wireStep(cfg, ctx, options, step.id));
	const sample = prepareDesignStep(
		cfg.spec.name,
		options.uiProjectRoot ?? cfg.root,
		step.id,
		loaded
	);
	const calls = stepFactoryCalls(cfg, ctx, options, runFactory);
	const stepInput = factoryStepInput(ctx.bag, step, ctx.receipts);
	const selection = stepModelSelection(cfg, options.lockedRung);
	const first = selection.modelLadder?.[0];
	const adapter = bindBenchmarkStep(
		ctx,
		buildStepAdapter({ cfg, root: options.uiProjectRoot }, ctx, step.id, calls.outsideAdapter)
	);
	const operation = cfg.spec.name + '/' + step.id;
	const bindModule = !cfg.mock && operation === 'UIBuildFactory/run-module-unit-tests';
	const startedAt = performance.now();
	const result = await runFactoryRunStep({
		loaded: { ...loaded, model: options.fixture?.[step.id] ?? loaded.model },
		deps: {
			step,
			mock: cfg.mock,
			tally: ctx.tally,
			ladder: options.ladderFixture?.[step.id],
			...selection,
			outsideAdapter: bindModule ? moduleHost(adapter, ctx.bag) : adapter,
			testActions: options.testActions,
			callFactory: calls.callFactory,
			paidModel: paidStepModel(ctx.paid, step, first, sample),
			paidModelForRung: (rung) => paidStepModel(ctx.paid, step, rung ?? first, sample)
		},
		input: stepInput,
		sleep: ctx.sleep
	});
	await finishFactoryCalls(calls, step, stepInput, result);
	recordFactoryStepTiming(ctx, operation, Math.max(0, performance.now() - startedAt));
	checkGateExit(cfg.spec.name, step, result);
	ctx.receipts.push(result.receipt);
	mergeStepOutputs(ctx.bag, result.outputs);
	options.onStepOutput?.(step.id, result.outputs);
	return result;
}

/** Run one factory flow's built steps in order and write `<out>/run-receipt.json`. */
export async function runFactory(name: string, options: FactoryRunOptions) {
	const cfg = parseRunConfig(name, options);
	const flow = pickFlow(cfg.spec, options.flow);
	const ctx = runContext(cfg, options);
	if (
		!options.deferInitialReceipt &&
		name === 'UIBuildFactory' &&
		!cfg.mock &&
		options.uiProjectRoot
	)
		await ensureInitialLiveBuildReceipt(options.uiProjectRoot, String(ctx.bag.name), ctx.bag);
	let stoppedAt: string | undefined;
	const runStep = (id: string) =>
		runFlowStep(cfg, ctx, cfg.spec.steps.find((s) => s.id === id)!, options);
	const rerunCodePart = (lockedRung?: FactoryAiLadderRung) =>
		runFlowStep(cfg, ctx, cfg.spec.steps.find((s) => s.id === 'code-part')!, {
			...options,
			lockedRung
		});
	for (const id of flow.steps) {
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow.name} names unknown step ${id}.`);
		const call = {
			factoryName: cfg.spec.name,
			bag: ctx.bag,
			step,
			receipts: ctx.receipts,
			runStep
		};
		if (stoppedAt) ctx.receipts.push(skipped(id, `not run: ${stoppedAt} stopped the run`));
		else if (await runWithDesignRecheck(call)) stoppedAt = id;
		else await maybeRunBuildDesignMatch({ cfg, ctx, options, step, rerunCodePart });
	}
	for (const step of cfg.spec.steps.filter((s) => !flow.steps.includes(s.id)))
		ctx.receipts.push(skipped(step.id, `not in flow ${flow.name}`));
	return writeRunReceipt(cfg, {
		name,
		flow: flow.name,
		stoppedAt,
		receipts: ctx.receipts,
		tally: ctx.tally
	});
}
