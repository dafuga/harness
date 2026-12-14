// @harness-uid u_rzlg566bjm
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	FactoryModelRung,
	FactoryStepMetrics
} from '../../../../packages/factory-runtime/src';
import { ExpectedCliError } from '../../../core/errors';
import { judgeFactoryStep } from '../factory-command/factoryBuildRows';
import { readApprovedFactoryPlan } from '../factory-command/factoryPlanApproval';
import type { FactoryPlannedPart } from '../factory-command/factoryPlan.types';
import type { FactoryTrialModelCaller, FactoryTrialResult } from './factoryOptimizePass.types';

/** Refuses `--live`: v1 trials run only on the mock model. */
export function refuseLiveTrials(live: boolean | undefined): void {
	if (live)
		throw new ExpectedCliError(
			'live-refused: --live trials are not available in v1; optimize passes run on the mock model only.'
		);
}

/** The step's approved plan part (its test rows) and the code `harness build factory` wrote for it. */
export function readTrialSubject(
	root: string,
	factory: string,
	stepId: string
): { part: FactoryPlannedPart; code: string } {
	const part = readApprovedFactoryPlan(factory, root).parts.find((p) => p.stepId === stepId);
	if (!part) throw new ExpectedCliError(`no-part: the approved plan has no part for ${stepId}.`);
	const file = join(root, 'output', 'built-factories', factory, 'steps', stepId, `${stepId}.ts`);
	if (!existsSync(file))
		throw new ExpectedCliError(
			`not-built: ${file} is missing. Run harness build factory ${factory}.`
		);
	return { part, code: readFileSync(file, 'utf8') };
}

/**
 * Part 3: run the step's own test rows `runs` times on the cheaper setting through the trial
 * model path; a failing row fails that trial. Refuses `live` in v1.
 */
export async function runFactoryTrials(input: {
	factory: string;
	part: FactoryPlannedPart;
	code: string;
	to: FactoryModelRung;
	caller: FactoryTrialModelCaller;
	runs: number;
	live?: boolean;
}): Promise<FactoryTrialResult[]> {
	refuseLiveTrials(input.live);
	const results: FactoryTrialResult[] = [];
	for (let trial = 1; trial <= input.runs; trial += 1) {
		const reply = await input.caller({
			factory: input.factory,
			stepId: input.part.stepId,
			...input.to,
			trial
		});
		const judged = await judgeFactoryStep(input.part, input.code);
		const failedRows = judged.verdicts.filter((v) => !v.passed).map((v) => v.rowId);
		results.push({
			trial,
			passed: failedRows.length === 0,
			failedRows,
			costUsd: reply.costUsd,
			durationMs: reply.durationMs,
			paid: reply.paid
		});
	}
	return results;
}

/** The trials as metrics the keep/revert gate compares. */
export function trialMetrics(trials: FactoryTrialResult[]): FactoryStepMetrics {
	const runs = trials.length;
	if (runs === 0) return { runs: 0, passRate: 0, avgCostUsd: 0, avgDurationMs: 0 };
	const sum = (pick: (trial: FactoryTrialResult) => number) =>
		trials.reduce((total, trial) => total + pick(trial), 0);
	return {
		runs,
		passRate: sum((trial) => (trial.passed ? 1 : 0)) / runs,
		avgCostUsd: sum((trial) => trial.costUsd) / runs,
		avgDurationMs: sum((trial) => trial.durationMs) / runs
	};
}
