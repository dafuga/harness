// @harness-uid u_kw7hf3onif
import type {
	FactoryJudgeOptions,
	FactoryRowOutcome as Outcome,
	FactoryStepFn as StepFn,
	FactoryJudgeRowVerdict,
	FactoryStepJudgement
} from './factoryBuild.types';
import { directProviderCall, hostAccess, loadStepExport } from './factoryBuildCode';
import { copiedDocShape } from './factoryBuildDocShapes';
import { scriptedFactoryDeps, unscriptedActionReason } from './factoryBuildDeps';
import { replayAiRow } from './factoryBuildRowsAi';
import {
	callOutcome,
	failureVerdict,
	shapeVerdict,
	verdict,
	isRecord,
	keptSample,
	rowInput,
	splitScripts
} from './factoryBuildRowSamples';
import { expectationProblem, hideHeldOut, withJudgeCases } from './factoryBuildRowCases';
import { factoryStepExportName, isAiPart, outsideActionFamilies } from './factoryBuildJudge';
import { judgeUpstreamSeam, settleStepCall as settle } from './factoryBuildSeam';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

const requiresReply = (row: FactoryJudgeRow, failure: boolean) =>
	!failure && !STOP_SCENARIOS.has(row.scenario);
const STOP_SCENARIOS = new Set<string>(['refused-action', 'transition']);

const passingOutput = (passed: boolean, failure: boolean, value: unknown) =>
	!failure && passed && isRecord(value) ? value : undefined;

/** Code parts: call the export with the row's inputs and compare the outputs to the contract. */
async function judgeCodeRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn,
	options: FactoryJudgeOptions
) {
	const failure = row.lane === 'failure' || row.scenario === 'failure';
	const names = failure || row.inputs?.length ? (row.inputs ?? []) : part.contract.inputs;
	const { input, script, actions } = splitScripts(rowInput(row, names, options.samples));
	const families = outsideActionFamilies(part, options.outsideActions);
	const scripted =
		isAiPart(part) || families.length > 0
			? scriptedFactoryDeps({ fields: part.contract.outputs, families, model: script, actions })
			: undefined;
	const outcome = await settle(() => fn(input, scripted?.deps));
	const missing = scripted && unscriptedActionReason(scripted.record, actions);
	const judged = {
		...outcomeVerdict(part, row, outcome, { failure, missing }),
		sample: keptSample(input, script, actions)
	};
	return { verdict: judged, output: passingOutput(judged.passed, failure, outcome.value) };
}

/** A row with an exact expectation is judged on that alone; others on their declared shape. */
function outcomeVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	outcome: Outcome,
	context: { failure: boolean; missing?: string }
) {
	return row.expect
		? valueVerdict(row, outcome, context.missing)
		: codeRowVerdict(part, row, outcome, context);
}

/** A refused-action or transition row passes with a declared refusal (a stop), on any lane. */
function codeRowVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	outcome: Outcome,
	{ failure, missing }: { failure: boolean; missing?: string }
) {
	const exclusive = callOutcome(part, row, outcome.value);
	if (exclusive !== undefined) {
		if (missing) return verdict(row, false, missing);
		if (!exclusive) return verdict(row, false, 'Expected exactly the named outcome.');
		return shapeVerdict(part, row, outcome.value);
	}
	if (requiresReply(row, failure) && missing) return verdict(row, false, missing);
	if (failure || (outcome.error && STOP_SCENARIOS.has(row.scenario)))
		return failureVerdict(part, row, outcome);
	if (outcome.error) return verdict(row, false, `Threw: ${outcome.error.message}`);
	return shapeVerdict(part, row, outcome.value);
}

function valueVerdict(row: FactoryJudgeRow, outcome: Outcome, missing?: string) {
	const unscripted = outcome.error ? undefined : missing;
	const problem = unscripted ?? expectationProblem(row, outcome);
	return verdict(row, !problem, problem ?? 'Gave exactly the expected result.');
}

/** An expected output also needs the tool checks to pass; an expected error replaces them. */
function aiValueVerdict(row: FactoryJudgeRow, replayed: Awaited<ReturnType<typeof replayAiRow>>) {
	if (!row.expect || (!replayed.verdict.passed && 'output' in row.expect)) return replayed.verdict;
	return valueVerdict(row, { value: replayed.output, error: replayed.error });
}

/** AI parts: run the code with recording tools and a scripted fake model; wording is never compared. */
async function judgeAiRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn,
	options: FactoryJudgeOptions
) {
	const wording = options.wording ?? 'Scripted reply.';
	const { input, script, actions } = splitScripts(
		rowInput(row, part.contract.inputs, options.samples)
	);
	const replayed = await replayAiRow(part, row, fn, {
		input,
		model: script,
		actions,
		wording,
		outsideActions: options.outsideActions
	});
	const replayVerdict = aiValueVerdict(row, replayed);
	const passedSuccess = replayVerdict.passed && row.scenario === 'success';
	const kept = script ?? (passedSuccess ? { reply: replayed.reply } : undefined);
	const copied = copiedDocShape(script?.reply);
	const judged = copied
		? verdict(
				row,
				false,
				`The $model sample copies the ${copied} shape example; write a reply for this row's inputs.`
			)
		: replayVerdict;
	const output =
		passedSuccess && !copied && isRecord(replayed.output) ? replayed.output : undefined;
	return { verdict: { ...judged, sample: keptSample(input, kept, actions) }, output };
}

async function judgeRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn | string,
	options: FactoryJudgeOptions
) {
	if (typeof fn === 'string') return { verdict: verdict(row, false, fn), output: undefined };
	return row.lane === 'ai-replay'
		? judgeAiRow(part, row, fn, options)
		: judgeCodeRow(part, row, fn, options);
}

const isPassingSuccessSample = (row: FactoryJudgeRow, v: FactoryJudgeRowVerdict) =>
	!row.heldOut &&
	v.passed &&
	row.lane !== 'failure' &&
	row.scenario !== 'failure' &&
	Boolean(v.sample);

async function evaluateRows(
	part: FactoryPlannedPart,
	fn: StepFn | string,
	options: FactoryJudgeOptions
) {
	const verdicts: FactoryJudgeRowVerdict[] = [];
	let sampleOutputs: Record<string, unknown> | undefined;
	let firstSuccessSample: Record<string, unknown> | undefined;
	for (const row of part.judgeRows) {
		const res = await judgeRow(part, row, fn, options);
		verdicts.push(hideHeldOut(row, res.verdict));
		if (!row.heldOut) sampleOutputs ??= res.output;
		if (!firstSuccessSample && isPassingSuccessSample(row, res.verdict))
			firstSuccessSample = res.verdict.sample;
	}
	return { verdicts, sampleOutputs, firstSuccessSample };
}

/** Run the written code on every test row of a part and measure the workload. */
export async function judgeFactoryStep(
	part: FactoryPlannedPart,
	code: string,
	options: FactoryJudgeOptions = {}
): Promise<FactoryStepJudgement> {
	const memBefore = process.memoryUsage().heapUsed;
	const start = performance.now();
	const fn =
		directProviderCall(code) ??
		hostAccess(code) ??
		(await loadStepExport(code, factoryStepExportName(part)));
	const judged = withJudgeCases(part, options.cases);
	const { verdicts, firstSuccessSample, ...rest } = await evaluateRows(judged, fn, options);
	let sampleOutputs = rest.sampleOutputs;
	if (typeof fn !== 'string' && firstSuccessSample && verdicts.every((v) => v.passed)) {
		const seam = await judgeUpstreamSeam(part, fn, firstSuccessSample, options);
		if (seam.verdict) verdicts.push(seam.verdict);
		sampleOutputs = seam.output ?? sampleOutputs;
	}
	const durationMs = Math.max(0, Number((performance.now() - start).toFixed(3)));
	const memoryBytes = Math.max(0, process.memoryUsage().heapUsed - memBefore);
	return { verdicts, workload: { durationMs, memoryBytes, gated: false }, sampleOutputs };
}
