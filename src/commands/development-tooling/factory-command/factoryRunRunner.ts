// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { prepareDesignStep } from '../build-command/designSelfCheckShell';
import type { FactoryRunOptions, FactoryRunReceipt, FactoryRunStepSpec } from './factoryRun.types';
import { finishFactoryCalls, stepFactoryCalls } from './factoryRunCallFactory';
import { loadRunStep, pickFlow } from './factoryRunLoad';
import { paidStepModel } from './factoryRunModel';
import {
	clearLimitResumeState,
	isResumableStepFailure,
	loadLimitResumeState,
	resumeOutputDir,
	saveLimitResumeState
} from './factoryRunResume';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { maybeRunVisualRepair } from './factoryRunRunnerRepair';
import { maybeRunPostTestFactoryStateJudge } from './factoryRunRunnerStateJudge';
import {
	buildModelHistory,
	factoryStepInput,
	loadCoordinatorFindingsMeta,
	mergeStepOutputs,
	parseRunConfig,
	runContext,
	skippedStep,
	writeRunReceipt
} from './factoryRunRunnerSetup';
import { runFactoryRunStep } from './factoryRunStep';
import {
	clearPendingTrackerUnavailable,
	consumePendingTrackerUnavailable
} from './factoryRunTrackerRetry';
import { wireStep } from './uiWiringRun';

export { factoryStepInput, mergeStepOutputs, resolveFactoryStepsDir } from './factoryRunRunnerSetup';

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
			stopBeforeModel: options.stopBeforeModel,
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
	await maybeRunPostTestFactoryStateJudge({ cfg, ctx, step, options, result });
	ctx.receipts.push(result.receipt);
	mergeStepOutputs(ctx.bag, result.outputs);
	if (step.id === 'test-part-and-eye-review' && ctx.tally.findingsFile && ctx.bag._coordinatorFindings) {
		const list = (ctx.tally.findingsInPrompts ??= []);
		if (!list.includes('eye-review')) list.push('eye-review');
	}
	options.onStepOutput?.(step.id, result.outputs);
	return (
		(result.receipt.status === 'failed' || result.receipt.status === 'command fault') &&
		step.failurePolicy !== 'continue'
	);
}

function hydrateSavedResume(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	saved: NonNullable<ReturnType<typeof loadLimitResumeState>>,
	options: FactoryRunOptions,
	coordinatorFindings?: string
): void {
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

/** Run one factory flow's built steps in order and write `<out>/run-receipt.json`. */
export async function runFactory(name: string, options: FactoryRunOptions): Promise<FactoryRunReceipt> {
	const baseCfg = parseRunConfig(name, options);
	const flow = pickFlow(baseCfg.spec, options.flow);
	const coordinatorFindingsMeta = loadCoordinatorFindingsMeta(options.reviewFindings ?? options.findingsFile);
	const coordinatorFindings = coordinatorFindingsMeta?.text;
	const saved =
		options.resume === true
			? loadLimitResumeState(baseCfg.outDir, name, flow.name, flow.steps, options.inputs, {
					resumeFrom: options.resumeFrom,
					coordinatorFindings
				})
			: undefined;
	const modelHistory = buildModelHistory(baseCfg, saved?.bag, Boolean(saved));
	const cfg: FactoryRunConfig = {
		...baseCfg,
		...(saved ? { outDir: resumeOutputDir(baseCfg.outDir) } : {}),
		...(modelHistory.length ? { modelHistory } : {})
	};
	const ctx = runContext(cfg, options);
	if (coordinatorFindingsMeta) {
		ctx.bag._coordinatorFindings = coordinatorFindingsMeta.text;
		ctx.tally.findingsFile = {
			file: coordinatorFindingsMeta.file,
			sha256: coordinatorFindingsMeta.sha256,
			source: 'coordinator'
		};
		ctx.tally.findingsInPrompts = [];
	}
	if (modelHistory.length) ctx.bag.__modelHistory = modelHistory;
	let startIndex = 0;
	if (saved) {
		startIndex = flow.steps.indexOf(saved.stoppedAt);
		hydrateSavedResume(cfg, ctx, saved, options, coordinatorFindings);
		ctx.bag._resumeSourceOutDir = baseCfg.outDir;
		if (coordinatorFindingsMeta) ctx.bag._coordinatorFindings = coordinatorFindingsMeta.text;
	}
	if (options.baseDir) ctx.bag._resumeBaseDir = options.baseDir;
	let stoppedAt: string | undefined;
	if (saved?.needsFreshModuleTests && flow.steps.includes('run-module-unit-tests')) {
		const modStep = cfg.spec.steps.find((s) => s.id === 'run-module-unit-tests');
		if (modStep) {
			for (let r = ctx.receipts.length - 1; r >= 0; r -= 1) {
				if (ctx.receipts[r].stepId === 'run-module-unit-tests') ctx.receipts.splice(r, 1);
			}
			if (await runFlowStep(cfg, ctx, modStep, options)) stoppedAt = 'run-module-unit-tests';
		}
	}
	let coordinatorReviewPending = Boolean(saved && coordinatorFindings);
	let smokeStop: FactoryRunReceipt['smokeStop'];
	for (let i = startIndex; i < flow.steps.length; i += 1) {
		const id = flow.steps[i];
		const step = cfg.spec.steps.find((s) => s.id === id);
		if (!step) throw new ExpectedCliError(`Flow ${flow.name} names unknown step ${id}.`);
		if (stoppedAt) {
			ctx.receipts.push(skippedStep(id, `not run: ${stoppedAt} stopped the run`));
			continue;
		}
		if (options.stopBeforeModel && step.id === 'test-part-and-eye-review') {
			smokeStop = {
				reason: 'ready-for-test-part',
				nextStep: step.id,
				message: 'test-part is ready to start',
				passedSteps: ctx.receipts.filter((r) => r.status === 'passed').map((r) => r.stepId)
			};
			break;
		}
		let stepFailed = false;
		try {
			stepFailed = await runFlowStep(cfg, ctx, step, options);
		} catch (err) {
			if (options.stopBeforeModel && (err as { code?: unknown })?.code === 'SMOKE_MODEL_STOP') {
				smokeStop = {
					reason: 'would-call-model',
					nextStep: step.id,
					message: `would now call the model for ${step.id}`,
					passedSteps: ctx.receipts.filter((r) => r.status === 'passed').map((r) => r.stepId)
				};
				break;
			}
			throw err;
		}
		const repair = await maybeRunVisualRepair({
			cfg,
			ctx,
			stepId: id,
			stepFailed,
			coordinatorFindings,
			coordinatorReviewPending,
			runStepFn: runFlowStep,
			options
		});
		coordinatorReviewPending = repair.coordinatorReviewPending;
		if (repair.stoppedAt) stoppedAt = repair.stoppedAt;
	}
	for (const step of cfg.spec.steps.filter((s) => !flow.steps.includes(s.id))) {
		ctx.receipts.push(skippedStep(step.id, `not in flow ${flow.name}`));
	}
	const stoppedReceipt = stoppedAt
		? [...ctx.receipts].reverse().find((r) => r.stepId === stoppedAt)
		: undefined;
	if (options.stopBeforeModel || smokeStop) {
		mkdirSync(cfg.outDir, { recursive: true });
		const smokeReportPath = join(cfg.outDir, 'smoke-report.json');
		const hasFault =
			Boolean(stoppedAt) ||
			ctx.receipts.some((r) => r.status === 'failed' || r.status === 'command fault');
		const smokeReceipt: FactoryRunReceipt = {
			name,
			flow: flow.name,
			mode: cfg.mock ? 'mock' : 'live',
			status: hasFault ? 'failed' : 'smoke',
			...(stoppedAt ? { stoppedAt } : {}),
			...(cfg.model ? { model: cfg.model } : {}),
			...(cfg.modelReason ? { modelReason: cfg.modelReason } : {}),
			...(cfg.modelHistory?.length ? { modelHistory: cfg.modelHistory } : {}),
			steps: ctx.receipts,
			costUsd: 0,
			paidCalls: 0,
			modelCalls: 0,
			actions: ctx.tally.actions,
			...(smokeStop ? { smokeStop } : {}),
			receiptPath: smokeReportPath
		};
		writeFileSync(smokeReportPath, JSON.stringify(smokeReceipt, null, 2) + '\n', 'utf8');
		return smokeReceipt;
	}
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
	return writeRunReceipt(cfg, { name, flow: flow.name, stoppedAt, receipts: ctx.receipts, tally: ctx.tally });
}
