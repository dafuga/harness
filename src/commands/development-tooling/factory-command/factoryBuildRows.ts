// @harness-uid u_kw7hf3onif
import type {
	FactoryJudgeOptions,
	FactoryRowOutcome as Outcome,
	FactoryStepFn as StepFn,
	FactoryJudgeRowVerdict,
	FactoryScriptedDeps,
	FactoryStepJudgement
} from './factoryBuild.types';
import type { FactoryReplayInput } from './factoryBuildDeps.types';
import { directProviderCall, hostAccess, loadStepExport } from './factoryBuildCode';
import { copiedDocShape } from './factoryBuildDocShapes';
import { actionRequestReason } from './factoryActionShapes';
import { linkedOperationForPart } from './factoryActionShapesCatalog';
import {
	contractIssue,
	prepareCodeJudge,
	replayDeps,
	unscriptedActionReason
} from './factoryBuildDeps';
import { isRecord, keptSample, rowInput, splitScripts } from './factoryBuildRowSamples';
import { factoryStepExportName, judgeAiStepReplay } from './factoryBuildJudge';
import { judgeUpstreamSeam, settleStepCall as settle } from './factoryBuildSeam';
import type { FactoryJudgeRow, FactoryPlannedPart } from './factoryPlan.types';

function verdict(row: FactoryJudgeRow, passed: boolean, reason: string): FactoryJudgeRowVerdict {
	return { rowId: row.id, lane: row.lane, passed, reason };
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

const LINKED_READ_PARTS = new Set([
	'ReadOpenAsksLinked',
	'ReadTasksBoardLinked',
	'ReadTaskDetailLinked',
	'ReadAgentsLinked',
	'ReadPlansLinked',
	'ReadRemindersLinked',
	'ReadChiefMessagesLinked'
]);
const LINKED_WRITE_PARTS = new Set(['SubmitAnswerLinked', 'SendChiefMessageLinked']);

type RecordedTrackerCall = { key: string; request: unknown; failed: boolean };
type FailureCheckContext = {
	input?: Record<string, unknown>;
	actions?: Record<string, { error?: unknown }>;
	trackerCalls?: readonly RecordedTrackerCall[];
};

function unwrapByContract(part: FactoryPlannedPart, value: unknown): Record<string, unknown> | null {
	if (!isRecord(value)) return null;
	const expectsWrapped = part.contract.outputs.length === 1 && part.contract.outputs[0] === 'result';
	if (expectsWrapped) {
		const keys = Object.keys(value);
		return keys.length === 1 && keys[0] === 'result' && isRecord(value.result) ? value.result : null;
	}
	return 'result' in value && Object.keys(value).length === 1 ? null : value;
}

function declaresUnavailable(part: FactoryPlannedPart): boolean {
	return /status\s*:\s*['"]unavailable['"]/i.test(part.contract.responsibility);
}

function hasSingleFailedOperationCall(
	ctx: FailureCheckContext | undefined,
	key: 'tracker:read' | 'tracker:write',
	operation: string
): boolean {
	if (ctx?.actions?.[key]?.error === undefined) return false;
	const calls = ctx.trackerCalls ?? [];
	if (calls.length !== 1) return false;
	const call = calls[0];
	if (call.key !== key || !call.failed || !isRecord(call.request)) return false;
	return actionRequestReason({ action: key, request: call.request }, operation) === undefined;
}

function isExactUnavailable(part: FactoryPlannedPart, payload: Record<string, unknown>): boolean {
	if (!declaresUnavailable(part)) return false;
	const keys = Object.keys(payload);
	return keys.length === 1 && keys[0] === 'status' && payload.status === 'unavailable';
}

function isExactUnconfirmedWrite(
	part: FactoryPlannedPart,
	linkedOp: string,
	payload: Record<string, unknown>,
	inputId: unknown
): boolean {
	if (!/\bunconfirmed\b/i.test(part.contract.responsibility)) return false;
	if (typeof inputId !== 'string' || inputId.length === 0) return false;
	if (payload.status !== 'unconfirmed' || payload.id !== inputId) return false;
	const allowOutcome = linkedOp !== 'SendChiefMessageLinked' && part.contract.outputs.includes('outcome');
	const keys = Object.keys(payload);
	if (!keys.every((k) => k === 'id' || k === 'status' || (allowOutcome && k === 'outcome'))) return false;
	return !('outcome' in payload) || payload.outcome === 'unconfirmed';
}

function observeTrackerCalls(
	deps: Record<string, unknown> | undefined
): { deps: Record<string, unknown> | undefined; trackerCalls: RecordedTrackerCall[] } {
	const trackerCalls: RecordedTrackerCall[] = [];
	if (!deps || typeof deps.tracker !== 'function') return { deps, trackerCalls };
	const orig = deps.tracker as (scope: unknown, arg?: unknown, ...rest: unknown[]) => Promise<unknown>;
	const wrapped: Record<string, unknown> = {
		...deps,
		tracker: async (scope: unknown, arg?: unknown, ...rest: unknown[]) => {
			const key = typeof scope === 'string' && scope ? `tracker:${scope}` : 'tracker';
			try {
				const out = await orig(scope, arg, ...rest);
				trackerCalls.push({ key, request: arg, failed: false });
				return out;
			} catch (err) {
				trackerCalls.push({ key, request: arg, failed: true });
				throw err;
			}
		}
	};
	return { deps: wrapped, trackerCalls };
}

function linkedReturnedFailureVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	value: unknown,
	ctx?: FailureCheckContext
): FactoryJudgeRowVerdict | undefined {
	if (row.scenario !== 'failure' || /invalid[-_]?input/i.test(row.id)) return undefined;
	const linkedOp = linkedOperationForPart(part);
	const payload = linkedOp ? unwrapByContract(part, value) : null;
	if (!linkedOp || !payload) return undefined;
	if (
		LINKED_READ_PARTS.has(linkedOp) &&
		hasSingleFailedOperationCall(ctx, 'tracker:read', linkedOp) &&
		isExactUnavailable(part, payload)
	) {
		return verdict(row, true, "Returned exact declared { status: 'unavailable' } on failed tracker:read.");
	}
	if (
		LINKED_WRITE_PARTS.has(linkedOp) &&
		hasSingleFailedOperationCall(ctx, 'tracker:write', linkedOp) &&
		isExactUnconfirmedWrite(part, linkedOp, payload, ctx?.input?.id)
	) {
		return verdict(row, true, 'Returned declared unconfirmed result for matching id on uncertain tracker:write.');
	}
	return undefined;
}

export function failureVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	outcome: Outcome,
	ctx?: FailureCheckContext
) {
	if (!outcome.error) {
		return (
			linkedReturnedFailureVerdict(part, row, outcome.value, ctx) ??
			verdict(row, false, 'Accepted the row inputs without a declared error.')
		);
	}
	const linkedOp = linkedOperationForPart(part);
	if (
		row.scenario === 'failure' &&
		!/invalid[-_]?input/i.test(row.id) &&
		linkedOp &&
		LINKED_READ_PARTS.has(linkedOp) &&
		ctx?.actions?.['tracker:read']?.error !== undefined &&
		declaresUnavailable(part)
	) {
		const code = outcome.error.code ?? outcome.error.message;
		return verdict(
			row,
			false,
			`Linked read declares { status: 'unavailable' } on tracker:read failure; must not throw ${String(code)}.`
		);
	}
	const declared = part.contract.errors;
	const raw = outcome.error.code;
	if (declared.length > 0 && (raw === undefined || raw === null || raw === '')) {
		const msg = `Threw an error with no code: ${outcome.error.message}. Set error.code to one of ${declared.join(', ')}.`;
		return verdict(row, false, msg);
	}
	const code = String(raw);
	if (declared.length > 0 && !declared.includes(code))
		return verdict(row, false, `Undeclared error code: ${code}`);
	return verdict(row, true, `Refused the row inputs with ${code}.`);
}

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
	const judge = prepareCodeJudge(part, options.outsideActions, { input, script, actions });
	const observed = observeTrackerCalls(judge?.deps as Record<string, unknown> | undefined);
	const outcome = await settle(() => fn(input, observed.deps));
	const missing =
		judge?.reason(outcome.value) ??
		(row.lane === 'call' ? await contractIssue(part, fn) : undefined);
	const judged = {
		...codeRowVerdict(part, row, outcome, {
			failure,
			missing,
			failureCtx: { input, actions, trackerCalls: observed.trackerCalls }
		}),
		sample: keptSample(input, script, actions)
	};
	return { verdict: judged, output: passingOutput(judged.passed, failure, outcome.value) };
}

/** A refused-action or transition row passes with a declared refusal (a stop), on any lane. */
function codeRowVerdict(
	part: FactoryPlannedPart,
	row: FactoryJudgeRow,
	outcome: Outcome,
	{ failure, missing, failureCtx }: { failure: boolean; missing?: string; failureCtx?: FailureCheckContext }
) {
	const finishes = !failure && !STOP_SCENARIOS.has(row.scenario);
	if (finishes && missing) return verdict(row, false, missing);
	if (failure || (outcome.error && STOP_SCENARIOS.has(row.scenario)))
		return failureVerdict(part, row, outcome, failureCtx);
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
	const replayed = await replayAiRow(part, row, fn, {
		input,
		model: script,
		actions,
		wording,
		outsideActions: options.outsideActions
	});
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
	const output =
		passedSuccess && !copied && isRecord(replayed.output) ? replayed.output : undefined;
	return { verdict: { ...judged, sample: keptSample(input, kept, actions) }, output };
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
	replay: FactoryReplayInput & { outsideActions?: string[] }
) {
	const { scenario, deps, record } = replayDeps(part, row, replay, replay.outsideActions);
	const outcome = await settle(() => fn(replay.input, deps));
	const missing =
		scenario === 'success' &&
		unscriptedActionReason(record, replay.actions, linkedOperationForPart(part));
	const result = missing
		? verdict(row, false, missing)
		: replayVerdict(part, row, replay, { scenario, record, outcome });
	return { verdict: result, reply: record.modelReplies.at(-1), output: outcome.value };
}

type ReplayRun = {
	scenario: ReturnType<typeof replayDeps>['scenario'];
	record: FactoryScriptedDeps;
	outcome: Outcome;
};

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
	v.passed && row.lane !== 'failure' && row.scenario !== 'failure' && Boolean(v.sample);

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
		verdicts.push(res.verdict);
		sampleOutputs ??= res.output;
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
	const { verdicts, firstSuccessSample, ...rest } = await evaluateRows(part, fn, options);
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
