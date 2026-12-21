import type { FactoryStepFn as StepFn } from './factoryBuild.types';
import type { FactoryReplayInput } from './factoryBuildDeps.types';
import { replayDeps, unscriptedActionReason } from './factoryBuildDeps';
import type { ReplayRun } from './factoryBuildRows.types';
import { failureVerdict, isRecord, verdict } from './factoryBuildRowSamples';
import { judgeAiStepReplay } from './factoryBuildJudge';
import { settleStepCall as settle } from './factoryBuildSeam';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

/** A model-failure row, or a row whose $model sample scripts the error the step stopped with. */
function stoppedOnModelFailure(scenario: string, code: unknown, script: unknown, tools: string[]) {
	return scenario === 'model-failure' || (Boolean(script) && code === script && !tools.length);
}

/** Replay one AI row; the last model reply comes back so a passing success row can keep it. */
export async function replayAiRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn,
	replay: FactoryReplayInput & { outsideActions?: string[] }
) {
	const { scenario, deps, record } = replayDeps(part, row, replay, replay.outsideActions);
	const outcome = await settle(() => fn(replay.input, deps));
	const missing = scenario === 'success' && unscriptedActionReason(record, replay.actions);
	const result = missing
		? verdict(row, false, missing)
		: replayVerdict(part, row, replay, { scenario, record, outcome });
	const reply = record.modelReplies.at(-1);
	return { verdict: result, reply, output: outcome.value, error: outcome.error };
}

function replayErrorVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	replay: FactoryReplayInput,
	run: ReplayRun
) {
	const code = run.outcome.error && (run.outcome.error.code ?? run.outcome.error.message);
	if (stoppedOnModelFailure(run.scenario, code, replay.model?.error, run.record.toolsCalled))
		return verdict(row, true, 'Model failure stopped the step.');
	if (run.scenario === 'refused-action') return failureVerdict(part, row, run.outcome);
	return verdict(row, false, `Threw: ${run.outcome.error?.message}`);
}

function replayVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	replay: FactoryReplayInput,
	run: ReplayRun
) {
	if (run.record.modelCalls === 0)
		return verdict(row, false, 'Never called deps.model (structuredDesignCall).');
	if (run.outcome.error) return replayErrorVerdict(part, row, replay, run);
	if (!isRecord(run.outcome.value)) return verdict(row, false, 'Returned no output object.');
	return judgeAiStepReplay(row, {
		scenario: run.scenario,
		toolsCalled: run.record.toolsCalled,
		toolInputs: run.record.toolInputs,
		output: run.outcome.value,
		wording: replay.wording
	});
}
