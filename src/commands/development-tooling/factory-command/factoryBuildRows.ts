// @harness-uid u_kw7hf3onif
import type {
	FactoryJudgeOptions,
	FactoryRowOutcome as Outcome,
	FactoryStepFn as StepFn,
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
import { evaluateRows } from './FactoryBuildFactory.rows';
import { recordRequests, requestVerdict } from './FactoryBuildFactory.requests';
import { aiValueVerdict, valueVerdict } from './FactoryBuildFactory.values';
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
	const { step, calls } = recordRequests(fn);
	const outcome = await settle(() => step(input, scripted?.deps));
	const missing = scripted && unscriptedActionReason(scripted.record, actions);
	const checked =
		valueVerdict(row, outcome, missing) ?? codeRowVerdict(part, row, outcome, { failure, missing });
	const judged = {
		...requestVerdict(row, checked, calls),
		sample: keptSample(input, script, actions)
	};
	return { verdict: judged, output: passingOutput(judged.passed, failure, outcome.value) };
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
	const { step, calls } = recordRequests(fn);
	const replayed = await replayAiRow(part, row, step, {
		input,
		model: script,
		actions,
		wording,
		outsideActions: options.outsideActions
	});
	const replayVerdict = requestVerdict(row, aiValueVerdict(row, replayed), calls);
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
	const { verdicts, firstSuccessSample, ...rest } = await evaluateRows(
		part,
		options,
		(judged, row) => judgeRow(judged, row, fn, options)
	);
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
