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
