// @harness-uid u_kw7hf3onif
import { isInfraFailure, maxInfraRetries } from './buildInfraRetry';
import type {
	BuildLadderStep,
	BuildWay,
	LadderPorts,
	LadderStepCall,
	LadderStepOutcome
} from './buildPartLadder.types';
import type { BuildCause, BuildPart } from './buildTask.types';
import { wireBrief } from './buildWireBrief';

interface StepSpec {
	way: BuildWay;
	step: BuildLadderStep;
	model: string;
	audit: boolean;
	paid: boolean;
}

interface StepContext {
	scripted?: string;
	lastRefusal?: string;
	isLast: boolean;
}

interface RowEntry {
	stage: 'code' | 'tester';
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	costUsd: number;
	cause?: BuildCause;
	minutes?: number;
	queuedMinutes?: number;
}

const haiku = 'claude-haiku-5-5';
const sonnet = 'claude-sonnet-5-5';

function buildSteps(hasShortlist: boolean, canScriptWire: boolean): StepSpec[] {
	const steps: StepSpec[] = [];
	if (hasShortlist && canScriptWire)
		steps.push({
			way: 'script-wire',
			step: 'script-wire',
			model: 'script',
			audit: true,
			paid: false
		});
	if (hasShortlist) {
		steps.push({ way: 'wire', step: 'haiku-wire-1', model: haiku, audit: true, paid: true });
		steps.push({ way: 'wire', step: 'haiku-wire-2', model: haiku, audit: true, paid: true });
	}
	steps.push({ way: 'write', step: 'haiku-write-1', model: haiku, audit: false, paid: true });
	steps.push({ way: 'write', step: 'haiku-write-2', model: haiku, audit: false, paid: true });
	steps.push({ way: 'write', step: 'sonnet-write-1', model: sonnet, audit: false, paid: true });
	return steps;
}

/**
 * Run the Phase 3 wire-first escalation ladder for one part:
 * script wire -> Haiku wire (x2) -> Haiku write (x2) -> Sonnet write (x1) -> contract block.
 * Infrastructure failures retry at the same step without spending a try.
 */
export async function runPartLadder(part: BuildPart, ports: LadderPorts): Promise<boolean> {
	const scripted =
		ports.shortlist.length === 1 ? ports.scriptWire?.(ports.shortlist, ports.rows) : undefined;
	const steps = buildSteps(ports.shortlist.length > 0, Boolean(scripted));
	let lastRefusal: string | undefined;
	for (const spec of steps) {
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
	if (outcome.status !== 'review' || outcome.error) return { refusal: outcome.error };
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
): Promise<'passed' | { refusal?: string }> {
	const tested = await ports.runTester(spec.step);
	const cause = testerCause(tested.passed, isLast);
	await recordRow(part, ports, spec, {
		stage: 'tester',
		actor: 'harness part tester',
		result: tested.passed ? 'pass' : 'fail',
		detail: tested.detail,
		costUsd: 0,
		cause
	});
	return tested.passed ? 'passed' : { refusal: tested.detail };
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
		const outcome = await invokeStep(ports, spec, ctx);
		const retryInfra = await recordAttempt(part, ports, spec, outcome);
		if (!retryInfra) return outcome.result;
	}
	return undefined;
}

async function invokeStep(ports: LadderPorts, spec: StepSpec, ctx: StepContext) {
	const clock = ports.now ?? (() => performance.now());
	const started = clock();
	try {
		const call = stepCall(ports, spec, ctx);
		return { result: await ports.runStep(call), minutes: (clock() - started) / 60_000 };
	} finally {
		if (spec.paid) ports.release();
	}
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
		intelligence: spec.model === haiku ? 'max' : 'medium',
		...(brief ? { brief } : {}),
		...(spec.way === 'script-wire' ? { source: ctx.scripted } : {}),
		...(ctx.lastRefusal ? { refusal: ctx.lastRefusal } : {})
	};
}

async function recordAttempt(
	part: BuildPart,
	ports: LadderPorts,
	spec: StepSpec,
	{ result: outcome, minutes }: { result: LadderStepOutcome; minutes: number }
) {
	const wrote = outcome.status === 'review' && !outcome.error;
	const retryInfra = !wrote && isInfraFailure(outcome.error);
	const detail = wrote
		? `worker committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	await recordRow(part, ports, spec, {
		stage: 'code',
		actor: outcome.model ?? spec.model,
		result: wrote ? 'pass' : 'fail',
		detail,
		costUsd: outcome.costUsd,
		cause: attemptCause(wrote, retryInfra),
		minutes,
		queuedMinutes: outcome.queuedMinutes
	});
	return retryInfra;
}

function attemptCause(wrote: boolean, retryInfra: boolean): BuildCause | undefined {
	if (wrote) return undefined;
	return retryInfra ? 'infra' : 'code';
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
		...(entry.cause ? { cause: entry.cause } : {}),
		...(entry.queuedMinutes !== undefined ? { queuedMinutes: entry.queuedMinutes } : {}),
		way: spec.way,
		step: spec.step,
		computer: ports.computer
	});
}
