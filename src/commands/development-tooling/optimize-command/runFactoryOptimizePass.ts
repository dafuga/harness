// @harness-uid u_2etjixcfbe
import {
	classifyFactoryStep,
	FactoryLessons,
	FactoryOptimizationLedger,
	factoryOptimizerRules,
	FactoryRunLog,
	judgeFactoryOptimization,
	pickFactoryStep
} from '../../../../packages/factory-runtime/src';
import type {
	FactoryOptimizePassOptions,
	FactoryOptimizePassReport
} from './factoryOptimizePass.types';
import { createMockTrialCaller } from './mockFactoryTrialCaller';
import { readFactorySpec } from './readFactoryOptimizeStatus';
import { recordFactoryOptimization } from './recordFactoryOptimization';
import {
	readTrialSubject,
	refuseLiveTrials,
	runFactoryTrials,
	trialMetrics
} from './runFactoryTrials';

/** Part 2: the step this pass tries, from status, the ladder, the ledger and LESSONS.md. */
async function pickStep(root: string, factory: string) {
	const spec = await readFactorySpec(root, factory);
	const runs = await new FactoryRunLog(root, factory).read();
	const ledger = await new FactoryOptimizationLedger(root, factory).read();
	const lessons = await new FactoryLessons(root).read();
	const rules = factoryOptimizerRules;
	const states = spec.steps.map((step) => classifyFactoryStep(step, runs, ledger, rules));
	const picked = pickFactoryStep({ spec, states, ledger, lessons }, rules);
	const state = states.find((candidate) => candidate.stepId === picked.pick?.stepId);
	return { spec, picked, before: state?.metrics };
}

/**
 * One `harness optimize factory <Name> --pass`: pick a step, run three mock trials of its own
 * rows on the cheaper model, judge keep or revert, and record it. Mock only in v1.
 */
export async function runFactoryOptimizePass(
	factory: string,
	options: FactoryOptimizePassOptions
): Promise<FactoryOptimizePassReport> {
	refuseLiveTrials(options.live);
	const { root } = options;
	const { spec, picked, before } = await pickStep(root, factory);
	const base = {
		factory,
		mode: 'mock' as const,
		message: picked.message,
		trials: [],
		paidCalls: 0
	};
	if (!picked.pick || !before) return base;
	const { pick } = picked;
	const subject = readTrialSubject(root, factory, pick.stepId);
	const trials = await runFactoryTrials({
		factory,
		...subject,
		to: pick.to,
		caller: options.trialCaller ?? createMockTrialCaller(before),
		runs: factoryOptimizerRules.trialRuns
	});
	const after = trialMetrics(trials);
	const verdict = judgeFactoryOptimization(before, after, factoryOptimizerRules);
	const recorded = await recordFactoryOptimization({
		root,
		spec,
		pick,
		before,
		after,
		verdict,
		prRunner: options.prRunner
	});
	const paidCalls = trials.filter((trial) => trial.paid).length;
	return { ...base, pick, trials, paidCalls, before, after, verdict, ...recorded };
}
