// @harness-uid u_kw7hf3onif
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
	FactoryJudgeOptions,
	FactoryRowOutcome as Outcome,
	FactoryStepFn as StepFn,
	FactoryJudgeRowVerdict,
	FactoryRowSamples,
	FactoryScriptedDeps,
	FactoryStepJudgement
} from './factoryBuild.types';
import type { FactoryReplayInput } from './factoryBuildDeps.types';
import { compileStepCode, directProviderCall, hostAccess } from './factoryBuildCode';
import { copiedDocShape } from './factoryBuildDocShapes';
import { replayDeps, scriptedFactoryDeps } from './factoryBuildDeps';
import { isRecord, keptSample, rowInput, splitScripts } from './factoryBuildRowSamples';
import {
	factoryStepExportName,
	isAiPart,
	judgeAiStepReplay,
	outsideActionFamilies
} from './factoryBuildJudge';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

const ROW_TIMEOUT_MS = 5_000;

function verdict(row: FactoryJudgeRow, passed: boolean, reason: string): FactoryJudgeRowVerdict {
	return { rowId: row.id, lane: row.lane, passed, reason };
}

function withSample(result: FactoryJudgeRowVerdict, sample: Record<string, unknown>) {
	return { ...result, sample };
}

/** Compile the written code and import its `execute<Name>` export from a private temp folder; a string is the refusal. */
export async function loadStepExport(code: string, exportName: string): Promise<StepFn | string> {
	const compiled = compileStepCode(code);
	if (!compiled.ok) return `does-not-compile: ${compiled.error}`;
	const dir = mkdtempSync(join(tmpdir(), 'factory-judge-'));
	try {
		const file = join(dir, 'step.mjs');
		writeFileSync(file, compiled.js);
		const mod = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<
			string,
			unknown
		>;
		const fn = mod[exportName];
		return typeof fn === 'function' ? (fn as StepFn) : `missing export ${exportName}`;
	} catch (error) {
		return `does-not-load: ${error instanceof Error ? error.message : String(error)}`;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

async function settle(run: () => Promise<unknown>): Promise<Outcome> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`timed out after ${ROW_TIMEOUT_MS}ms`)),
			ROW_TIMEOUT_MS
		);
	});
	try {
		return { value: await Promise.race([run(), timeout]) };
	} catch (error) {
		const err = error as { message?: unknown; code?: unknown };
		return { error: { message: String(err?.message ?? error), code: err?.code } };
	} finally {
		clearTimeout(timer);
	}
}

function shapeVerdict(part: FactoryPlannedPart, row: FactoryJudgeRow, value: unknown) {
	if (!isRecord(value)) return verdict(row, false, 'Returned no output object.');
	const expected = row.expectedOutputFields ?? part.contract.outputs;
	const missing = expected.find((field) => !(field in value));
	if (missing) return verdict(row, false, `Missing output field: ${missing}`);
	const unknown = Object.keys(value).find((field) => !part.contract.outputs.includes(field));
	if (unknown) return verdict(row, false, `Unknown output field: ${unknown}`);
	return verdict(row, true, `Returned [${expected.join(', ')}] for ${row.scenario}.`);
}

function failureVerdict(part: FactoryPlannedPart, row: FactoryJudgeRow, outcome: Outcome) {
	if (!outcome.error)
		return verdict(row, false, 'Accepted the row inputs without a declared error.');
	const declared = part.contract.errors;
	const code = String(outcome.error.code);
	if (declared.length > 0 && !declared.includes(code)) {
		return verdict(row, false, `Undeclared error code: ${code}`);
	}
	return verdict(row, true, `Refused the row inputs with ${code}.`);
}

const STOP_SCENARIOS = new Set<string>(['refused-action', 'transition']);

/** Code parts: call the export with the row's inputs and compare the outputs to the contract. */
async function judgeCodeRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn,
	samples?: FactoryRowSamples
) {
	const failure = row.lane === 'failure' || row.scenario === 'failure';
	const names = failure || row.inputs?.length ? (row.inputs ?? []) : part.contract.inputs;
	const { input, script, actions } = splitScripts(rowInput(row, names, samples));
	const kept = keptSample(input, script, actions);
	const families = outsideActionFamilies(part);
	const deps =
		isAiPart(part) || families.length > 0
			? scriptedFactoryDeps({ fields: part.contract.outputs, families, model: script, actions })
					.deps
			: undefined;
	const outcome = await settle(() => fn(input, deps));
	return withSample(codeRowVerdict(part, row, outcome, failure), kept);
}

/** A refused-action or transition row passes with a declared refusal (a stop), on any lane. */
function codeRowVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	outcome: Outcome,
	failure: boolean
) {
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
	options: { wording: string; samples?: FactoryRowSamples }
) {
	const { input, script, actions } = splitScripts(
		rowInput(row, part.contract.inputs, options.samples)
	);
	const scripts = { model: script, actions, wording: options.wording };
	const replayed = await replayAiRow(part, row, fn, { input, ...scripts });
	const passedSuccess = replayed.verdict.passed && row.scenario === 'success';
	const kept = script ?? (passedSuccess ? { reply: replayed.reply } : undefined);
	const copied = copiedDocShape(script?.reply);
	const judged = copied
		? verdict(
				row,
				false,
				`The $model sample copies the ${copied} shape example; write a reply for this row's inputs.`
			)
		: replayed.verdict;
	return withSample(judged, keptSample(input, kept, actions));
}

/** A model-failure row, or a row whose $model sample scripts the error the step stopped with. */
function stoppedOnModelFailure(scenario: string, code: unknown, script: unknown, tools: string[]) {
	return scenario === 'model-failure' || (Boolean(script) && code === script && !tools.length);
}

/** Replay one AI row; the last model reply comes back so a passing success row can keep it. */
async function replayAiRow(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	fn: StepFn,
	replay: FactoryReplayInput
) {
	const { scenario, deps, record } = replayDeps(part, row, replay);
	const outcome = await settle(() => fn(replay.input, deps));
	const result = replayVerdict(row, replay, { scenario, record, outcome });
	return { verdict: result, reply: record.modelReplies.at(-1) };
}

function replayVerdict(
	row: FactoryJudgeRow,
	replay: FactoryReplayInput,
	run: {
		scenario: ReturnType<typeof replayDeps>['scenario'];
		record: FactoryScriptedDeps;
		outcome: Outcome;
	}
) {
	const { scenario, record, outcome } = run;
	const { toolsCalled, toolInputs } = record;
	if (record.modelCalls === 0)
		return verdict(row, false, 'Never called deps.model (structuredDesignCall).');
	const code = outcome.error && (outcome.error.code ?? outcome.error.message);
	if (outcome.error && stoppedOnModelFailure(scenario, code, replay.model?.error, toolsCalled)) {
		return verdict(row, true, 'Model failure stopped the step.');
	}
	if (outcome.error) return verdict(row, false, `Threw: ${outcome.error.message}`);
	if (!isRecord(outcome.value)) return verdict(row, false, 'Returned no output object.');
	return judgeAiStepReplay(row, {
		scenario,
		toolsCalled,
		toolInputs,
		output: outcome.value,
		wording: replay.wording
	});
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
	const verdicts: FactoryJudgeRowVerdict[] = [];
	for (const row of part.judgeRows) {
		if (typeof fn === 'string') verdicts.push(verdict(row, false, fn));
		else if (row.lane === 'ai-replay')
			verdicts.push(
				await judgeAiRow(part, row, fn, {
					wording: options.wording ?? 'Scripted reply.',
					samples: options.samples
				})
			);
		else verdicts.push(await judgeCodeRow(part, row, fn, options.samples));
	}
	const durationMs = Math.max(0, Number((performance.now() - start).toFixed(3)));
	const memoryBytes = Math.max(0, process.memoryUsage().heapUsed - memBefore);
	return { verdicts, workload: { durationMs, memoryBytes, gated: false } };
}
