import type { FactoryBuiltStepResult } from './factoryBuild.types';
import { recordFactoryRun } from './recordFactoryRun';
import type { replayJudgeBuiltFactory } from './factoryBuildReplayJudge';

/** One line a step, then the three counts, so a missing value is never read as a pass. */
export function printReplay(result: Awaited<ReturnType<typeof replayJudgeBuiltFactory>>) {
	for (const step of result.parts) console.log(step.stepId + ' ' + step.status);
	const { passed, failed, noExpectedValues, requestsNotChecked } = result.counts;
	console.log(
		`${passed} passed, ${failed} failed, ${noExpectedValues} with no expected values yet, ` +
			`${requestsNotChecked} with requests not checked`
	);
}

/** What the build sheet writes on a part. */
export const STEP_CHIP = {
	passed: 'Passed',
	failed: 'Failed',
	'no-expected-values': 'No expected values',
	none: 'Not built'
} as const;

/** Log only the steps this build judged; the log lists the kept ones as skipped. */
export const recordJudgedRun: typeof recordFactoryRun = (run) =>
	recordFactoryRun({
		...run,
		steps: run.steps.filter((step) => step.status !== 'no-expected-values')
	});

/** One line of the pull request: a kept step is never written as passed. */
export function stepLine(step: FactoryBuiltStepResult): string {
	return step.status === 'no-expected-values'
		? `- ${step.stepId}: no expected values yet, kept unchanged (not passed)`
		: `- ${step.stepId}: ${step.verdicts.length} rows passed, ${step.attempts} attempt(s)`;
}

/** What the build prints about kept steps. */
export function keptNote(steps: FactoryBuiltStepResult[]): string {
	const kept = steps.filter((step) => step.status === 'no-expected-values').length;
	return kept ? ` · No expected values, kept unchanged: ${kept}` : '';
}
