// @harness-uid u_kw7hf3onif
import { isInfraFailure, maxInfraRetries } from './buildInfraRetry';
import type {
	LadderPorts,
	LadderStepCall,
	LadderStepOutcome,
	RowEntry,
	StepContext,
	StepSpec
} from './buildPartLadder.types';
import { buildSteps, stepsSpent } from './buildPartSteps';
import { turnsTaken } from './buildRetry';
import type { BuildCause, BuildPart } from './buildTask.types';
import { wireBrief } from './buildWireBrief';
import { commandEffort } from './commandModelRoute';

/**
 * Run the Phase 3 wire-first retry ladder for one part:
 * script wire -> wire (x2) -> write (x3) -> contract block. A coder's rung is run at max effort by
 * the build's coder, or by whoever the build's port gives the round to; its step names the round.
 * Infrastructure failures retry at the same step without spending a try. Steps a part spent in an
 * earlier build or continue are not run again.
 */
export async function runPartLadder(part: BuildPart, ports: LadderPorts): Promise<boolean> {
	const scripted =
		ports.shortlist.length === 1 ? ports.scriptWire?.(ports.shortlist, ports.rows) : undefined;
	const steps = buildSteps(ports.shortlist.length > 0, Boolean(scripted));
	const spent = stepsSpent(part);
	let lastRefusal: string | undefined;
	for (const spec of steps) {
		if (spent.has(spec.step)) continue;
		const isLast = spec === steps.at(-1);
		const result = await executeStep(part, ports, spec, { scripted, lastRefusal, isLast });
		if (result === 'passed') return true;
		if (result === 'stopped') return false;
		lastRefusal = result.refusal;
	}
	return false;
}

async function executeStep(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	ctx: StepContext
): Promise<'passed' | 'stopped' | { refusal?: string }> {
	const outcome = await runWithInfraRetries(part, ports, spec, ctx);
	if (!outcome) return 'stopped';
	if (outcome.status !== 'review' || outcome.error) {
		const halted = await ports.failed?.(spec.step, outcome, ctx.isLast);
		return halted === 'stop' ? 'stopped' : { refusal: outcome.error };
	}
	const refused = await checkWireAudit(part, ports, spec, outcome.source ?? '');
	if (refused) return { refusal: refused };
	return checkTester(part, ports, spec, ctx.isLast);
}

async function checkWireAudit(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	source: string
): Promise<string | undefined> {
	if (!spec.audit || !ports.auditWireOnly) return undefined;
	const findings = ports.auditWireOnly({ target: part.target, source, catalog: ports.shortlist });
	if (!findings.length) return undefined;
	const detail = `wire-only audit refused: ${findings.map((f) => f.message).join('; ')}`;
	await recordRow(part, ports, spec, {
		stage: 'tester',
		actor: 'harness wire audit',
		result: 'fail',
		detail,
		costUsd: 0,
		cause: 'code'
	});
	return detail;
}

async function checkTester(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	isLast: boolean
): Promise<'passed' | 'stopped' | { refusal?: string }> {
	const tested = await ports.runTester(spec.step);
	const cause = tested.cause ?? testerCause(tested.passed, isLast);
	await recordRow(part, ports, spec, {
		stage: 'tester',
		actor: tested.actor ?? 'harness part tester',
		result: tested.passed ? 'pass' : 'fail',
		detail: tested.detail,
		costUsd: 0,
		cause
	});
	if (tested.passed) return 'passed';
	return tested.stop ? 'stopped' : { refusal: tested.detail };
}

function testerCause(passed: boolean, isLast: boolean): BuildCause | undefined {
	if (passed) return undefined;
	return isLast ? 'contract' : 'code';
}

async function runWithInfraRetries(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	ctx: StepContext
): Promise<LadderStepOutcome | undefined> {
	for (let infra = 0; infra <= maxInfraRetries; infra++) {
		if (spec.paid && !(await ports.reserve())) return undefined;
		try {
			const outcome = await invokeStep(ports, spec, ctx);
			// The spend is on the receipt before it is released, so no other part overspends beside it.
			const retryInfra = await recordAttempt(part, ports, spec, outcome);
			if (!retryInfra) return outcome.result;
		} finally {
			if (spec.paid) ports.release();
		}
	}
	return undefined;
}

async function invokeStep(ports: LadderPorts, spec: StepSpec, ctx: StepContext) {
	const clock = ports.now ?? (() => performance.now());
	const started = clock();
	const call = stepCall(ports, spec, ctx);
	return { result: await ports.runStep(call), minutes: (clock() - started) / 60_000 };
}

function stepCall(ports: LadderPorts, spec: StepSpec, ctx: StepContext): LadderStepCall {
	const brief =
		spec.way === 'wire'
			? wireBrief({
					crop: ports.crop,
					rows: ports.rows,
					shortlist: ports.shortlist,
					refusal: ctx.lastRefusal
				})
			: undefined;
	return {
		way: spec.way,
		step: spec.step,
		model: spec.model,
		intelligence: commandEffort,
		...(brief ? { brief } : {}),
		...(spec.way === 'script-wire' ? { source: ctx.scripted } : {}),
		...(ctx.lastRefusal ? { refusal: ctx.lastRefusal } : {})
	};
}

const isRetryableInfra = (outcome: LadderStepOutcome, wrote: boolean) =>
	!wrote && !outcome.cause && (outcome.status === 'idle' || isInfraFailure(outcome.error));

async function recordAttempt(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	{ result: outcome, minutes }: { result: LadderStepOutcome; minutes: number }
) {
	const wrote = outcome.status === 'review' && !outcome.error;
	const retryInfra = isRetryableInfra(outcome, wrote);
	const cause = attemptCause(wrote, retryInfra, outcome.cause);
	const detail = wrote
		? `worker committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	await recordRow(part, ports, spec, {
		stage: 'code',
		actor: outcome.model ?? spec.model,
		result: wrote ? 'pass' : 'fail',
		detail,
		costUsd: outcome.costUsd,
		cause,
		turns: spec.paid ? turnsTaken(outcome, cause) : 0,
		minutes,
		queuedMinutes: outcome.queuedMinutes
	});
	return retryInfra;
}

function attemptCause(wrote: boolean, retryInfra: boolean, named?: BuildCause) {
	if (wrote) return undefined;
	return named ?? (retryInfra ? 'infra' : 'code');
}

async function recordRow(part: BuildPart, ports: LadderPorts, spec: StepSpec, entry: RowEntry) {
	part.way = spec.way;
	part.step = spec.step;
	part.computer = ports.computer;
	await ports.record({
		stage: entry.stage,
		actor: entry.actor,
		result: entry.result,
		detail: entry.detail,
		minutes: entry.minutes ?? 0,
		costUsd: entry.costUsd,
		...(entry.turns !== undefined ? { turns: entry.turns } : {}),
		...(entry.cause ? { cause: entry.cause } : {}),
		...(entry.queuedMinutes !== undefined ? { queuedMinutes: entry.queuedMinutes } : {}),
		way: spec.way,
		step: spec.step,
		computer: ports.computer
	});
}
