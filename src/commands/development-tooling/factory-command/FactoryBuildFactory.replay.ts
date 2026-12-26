import type { FactoryJudgeOptions } from './factoryBuild.types';
import { missingValues, readJudgeCases } from './FactoryBuildFactory.values';
import { judgeFactoryStep } from './factoryBuildRows';
import type { FactoryPlannedPart } from './factoryPlan.types';
import type { ReplayStepStatus } from './FactoryBuildFactory.replay.types';
export type { ReplayStepStatus } from './FactoryBuildFactory.replay.types';

/** A wrong value outranks a missing one, then unchecked outside calls; only none of them is a pass. */
function stepStatus(failed: boolean, unvalued: boolean, unchecked: boolean): ReplayStepStatus {
	if (failed) return 'failed';
	if (unvalued) return 'no-expected-values';
	return unchecked ? 'requests-not-checked' : 'passed';
}

export async function replayStep(
	part: FactoryPlannedPart,
	code: string,
	options: FactoryJudgeOptions & { outDir: string }
) {
	const cases = readJudgeCases(options.outDir, part.stepId);
	const judged = await judgeFactoryStep(part, code, { ...options, cases });
	const verdicts = judged.verdicts.map(({ rowId, lane, passed, reason, requestsUnchecked }) => ({
		rowId,
		lane,
		passed,
		reason,
		...(requestsUnchecked ? { requestsUnchecked } : {})
	}));
	const missing = missingValues(part, cases);
	const failed = !verdicts.length || verdicts.some((row) => !row.passed);
	const requestsUnchecked = verdicts.some((row) => row.requestsUnchecked);
	const status = stepStatus(failed, !!missing, requestsUnchecked);
	return { status, passed: status === 'passed', missing, requestsUnchecked, verdicts };
}

export function replayTotals(parts: { stepId: string; status: ReplayStepStatus }[]) {
	const count = (status: ReplayStepStatus) => parts.filter((part) => part.status === status).length;
	const counts = {
		passed: count('passed'),
		failed: count('failed'),
		noExpectedValues: count('no-expected-values'),
		requestsNotChecked: count('requests-not-checked')
	};
	const status = stepStatus(
		counts.failed > 0,
		counts.noExpectedValues > 0,
		counts.requestsNotChecked > 0
	);
	const unvalued = parts.filter((part) => part.status === 'no-expected-values');
	const unvaluedSteps = unvalued.map((part) => part.stepId);
	return { status, passed: status === 'passed', counts, unvaluedSteps };
}
