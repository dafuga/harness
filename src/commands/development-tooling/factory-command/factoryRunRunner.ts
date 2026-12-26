// @harness-uid u_kw7hf3onif
import { phase } from '../../../utils/development-tooling/buildTiming';
import { bindBenchmarkStep, recordFactoryStepTiming } from './factoryRunUiBenchmark';
import { buildStepAdapter } from './factoryRunUiBuildPush';
import { ensureInitialLiveBuildReceipt } from './uiInitialBuildReceipt';
import { wireStep } from './uiWiringRun';
import { writeRunReceipt } from './factoryRunReceipt';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { ExpectedCliError } from '../../../core/errors';
import type {
	FactoryOutsideAdapter,
	FactoryRunOptions,
	FactoryRunStepSpec
} from './factoryRun.types';
import { loadRunStep, pickFlow } from './factoryRunLoad';
import { paidStepModel } from './factoryRunModel';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { finishFactoryCalls, stepFactoryCalls } from './factoryRunCallFactory';
import { runFactoryRunStep } from './factoryRunStep';
import { prepareDesignStep, runWithDesignRecheck } from '../build-command/designSelfCheckShell';
import { maybeRunBuildDesignMatch } from './factoryRunUiDesignMatchHook';
import { factoryStepInput } from './factorySharedInputs';
import type { FactoryAiLadderRung } from '../../../../packages/factory-runtime/src';
import {
	parseRunConfig,
	runContext,
	skippedStepReceipt as skipped
} from './factoryRunRunnerContext';

export { factoryStepInput };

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

function stepRunner(cfg: FactoryRunConfig, ctx: FactoryRunContext, options: FactoryRunOptions) {
	return (id: string) => {
		const run = () => runFlowStep(cfg, ctx, cfg.spec.steps.find((s) => s.id === id)!, options);
		if (cfg.spec.name !== 'UIBuildFactory') return phase('step', run, id);
		if (['run-module-unit-tests', 'run-test-factory'].includes(id)) return phase('units', run, id);
		if (id === 'land-wave') return phase('edits', run, id);
		if (id === 'prepare-targets-and-judge') return phase('prototype', run, id);
		return phase('step', run, id);
	};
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
	const runStep = stepRunner(cfg, ctx, options);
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
