import type {
	FactoryJudgeRowVerdict,
	FactoryJudgeOptions,
	FactoryRowOutcome
} from './factoryBuild.types';
import { hideHeldOut, readJudgeCases, withJudgeCases } from './FactoryBuildFactory.values';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

type Judged = { verdict: FactoryJudgeRowVerdict; output?: FactoryRowOutcome['value'] };

const isPassingSuccessSample = (row: FactoryJudgeRow, v: FactoryJudgeRowVerdict) =>
	!row.heldOut &&
	v.passed &&
	row.lane !== 'failure' &&
	row.scenario !== 'failure' &&
	Boolean(v.sample);

/** Judge the plan rows with their cases; nothing about a held-out row is carried forward. */
export async function evaluateRows(
	part: FactoryPlannedPart,
	options: FactoryJudgeOptions,
	judge: (judged: FactoryPlannedPart, row: FactoryJudgeRow) => Promise<Judged>
) {
	const stored = options.outDir ? readJudgeCases(options.outDir, part.stepId) : [];
	const judged = withJudgeCases(part, options.cases ?? stored);
	const verdicts: FactoryJudgeRowVerdict[] = [];
	let sampleOutputs: Record<string, unknown> | undefined;
	let firstSuccessSample: Record<string, unknown> | undefined;
	for (const row of judged.judgeRows) {
		const res = await judge(judged, row);
		verdicts.push(hideHeldOut(row, res.verdict));
		if (!row.heldOut) sampleOutputs ??= res.output as Record<string, unknown> | undefined;
		if (!firstSuccessSample && isPassingSuccessSample(row, res.verdict))
			firstSuccessSample = res.verdict.sample;
	}
	return { verdicts, sampleOutputs, firstSuccessSample };
}
