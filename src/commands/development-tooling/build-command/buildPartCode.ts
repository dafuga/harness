// @harness-uid u_kw7hf3onif
import { hostname } from 'node:os';
import { brokeUser, changeReport, changeWords, compatStop, compatWords } from './buildChangeCheck';
import { blamesChild } from './buildChildRequeue';
import { lostChild } from './buildLaunchRetry';
import { runPartLadder } from './buildPartLadder';
import type { LadderPorts, LadderState, LadderStepOutcome } from './buildPartLadder.types';
import { roundWork } from './buildRoundCoder';
import type { CostRange } from './buildRetry.types';
import type { BuildCause, BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

/**
 * Code and tester for one part: its worker climbs the part's retry ladder, one Haiku max run per
 * step, until the shared tester passes or the ladder is spent. Each step reserves its spend first.
 * After two rounds that failed on real rows or were stopped at the call or part limit, the next is
 * written by the fallback coder.
 */
export async function codePart(run: TaskRun, part: BuildPart) {
	if (run.stopped) return false;
	return runPartLadder(part, partLadderPorts(run, part));
}

/** The first part the budget refuses holds the one budget row; the build stops after its wave. */
export function refuse(run: TaskRun, part: BuildPart) {
	if (run.stopped) return false;
	run.stopped = true;
	const { receipt, ports } = run;
	const detail = `USD ${receipt.costUsd.toFixed(3)} of ${receipt.budgetUsd} spent; stopped before ${part.component}`;
	const row = { stage: 'code' as const, actor: 'budget', result: 'fail' as const, detail };
	return run.record(part, { ...row, costUsd: 0, cause: 'budget' }, ports.now());
}

/** A worker's turn failed before; the script's judgement of an existing part was no turn. */
const noTurn = new Set<string | undefined>(['budget', 'differs']);
const attempted = (part: BuildPart) =>
	part.stages.some(
		(row) => row.result === 'fail' && row.stage !== 'contracts' && !noTurn.has(row.cause)
	);

const authRx = /not logged in|authentication|oauth token|please run \/login|invalid api key/i;
const authError = (text: string | undefined) => Boolean(text && authRx.test(text));

/** The live effects of one part's ladder: the task queue's worker, the shared tester and the receipt. */
export function partLadderPorts(run: TaskRun, part: BuildPart): LadderPorts {
	const { ports } = run;
	const state: LadderState = { halted: false };
	let range: CostRange | undefined;
	return {
		computer: hostname().split('.')[0],
		shortlist: [],
		rows: [],
		now: ports.now,
		reserve: async () => {
			if (state.halted || run.stopped) return false;
			if (await run.budget.reserve()) return true;
			await refuse(run, part);
			return false;
		},
		release: () => run.budget.release(),
		record: async (row) => {
			// A round's code row says when its cost is an estimate: the range of its worker run.
			part.stages.push(row.stage === 'code' && range ? { ...row, costRangeUsd: range } : row);
			run.receipt.costUsd += row.costUsd;
			await run.save();
		},
		runStep: async () => {
			const worked = await runWorker(run, part, state);
			range = worked.costRangeUsd;
			return worked;
		},
		failed: (_step, outcome, isLast) => afterFailure(run, part, state, { outcome, isLast }),
		runTester: () => judgeStep(run, part, state)
	};
}

async function runWorker(run: TaskRun, part: BuildPart, state: LadderState) {
	try {
		state.last = await work(run, part);
		part.checkpoint = state.last.checkpoint;
		return { ...state.last, ...authCause(state.last) };
	} catch (error) {
		state.halted = true;
		return thrown(error);
	}
}

/** After a worker failed: read what it broke, keep its last verdict, and say whether to go on. */
async function afterFailure(
	run: TaskRun,
	part: BuildPart,
	state: LadderState,
	{ outcome, isLast }: { outcome: LadderStepOutcome; isLast: boolean }
) {
	if (outcome.cause === 'auth') run.stopped = true;
	if (state.halted || run.stopped) return 'stop';
	// A worker that took no coder turn is the build's own trouble, not the part's.
	if (outcome.turns === 0) return 'stop';
	const change = await changeReport(run, part);
	if (brokeUser(change)) {
		state.halted = true;
		await compatStop(run, part, change);
		return 'stop';
	}
	const said = await failedVerdict(run, part, isLast ? 'contract' : 'code', changeWords(change));
	return said && (await blamesChild(run, part, said)) ? 'stop' : undefined;
}

/** After a worker wrote: the shared tester's word, or the change check's when it broke a user. */
async function judgeStep(run: TaskRun, part: BuildPart, state: LadderState) {
	const change = await changeReport(run, part);
	const ok = Boolean(state.last?.checkPassed);
	const said = await testerWords(run, part, ok);
	if (ok) return { passed: true, ...said };
	if (!brokeUser(change)) {
		const detail = said.detail + changeWords(change);
		return { passed: false, ...said, detail, stop: await blamesChild(run, part, detail) };
	}
	state.halted = true;
	run.stopped = true;
	const actor = 'harness change check';
	return {
		passed: false,
		actor,
		detail: compatWords(run, part, change),
		cause: 'compat' as const,
		stop: true
	};
}

/** Start the worker for one step. A verdict an earlier build of the plan run left is dropped first. */
async function work(run: TaskRun, part: BuildPart): Promise<LadderStepOutcome> {
	const { build, ports } = run;
	if (attempted(part)) await ports.retry(part.task);
	if (build.judge) await ports.forget(build.judge, part);
	return roundWork(run, part);
}

/** A worker that cannot start for want of a login ends the whole build, as the part's own trouble. */
function authCause(outcome: LadderStepOutcome): { cause?: BuildCause } {
	const failed = outcome.status !== 'review' || Boolean(outcome.error);
	return failed && outcome.costUsd === 0 && authError(outcome.error) ? { cause: 'auth' } : {};
}

/** A child the runtime lost is the build's own trouble, never the part's contract. */
function thrown(error: unknown): LadderStepOutcome {
	const said = error instanceof Error ? error.message : String(error);
	const lost = lostChild(error);
	const base = { status: 'failed' as const, costUsd: 0, checkPassed: false, turns: 0 };
	if (!lost) return { ...base, error: said };
	return { ...base, error: `the runtime lost a child command: ${said}`, cause: 'spawn' };
}

/** When a worker fails after running the shared tester, keep its last verdict in the receipt. */
async function failedVerdict(
	run: TaskRun,
	part: BuildPart,
	cause: BuildCause,
	change: string
): Promise<string | undefined> {
	if (!run.build.judge) return undefined;
	const said = await run.ports.verdict(run.build.judge, part).catch(() => undefined);
	if (!said) return undefined;
	const detail = `judge ${run.build.judge.hash}: ${said}${change}`;
	const row = { stage: 'tester' as const, actor: 'harness part tester', result: 'fail' as const };
	await run.record(part, { ...row, detail, costUsd: 0, cause }, run.ports.now());
	return detail;
}

/** Who judged the part and what they said: the shared tester when the build fixed rows. */
async function testerWords({ build, ports }: TaskRun, part: BuildPart, ok: boolean) {
	const own = `${part.test} ${ok ? 'passed' : 'did not pass'}`;
	if (!build.judge) return { actor: 'harness task check', detail: own };
	const said = await ports.verdict(build.judge, part).catch(() => undefined);
	const none = ok ? own : `no verdict: ${part.test} did not pass or the tester did not run`;
	return {
		actor: 'harness part tester',
		detail: `judge ${build.judge.hash}: ${said ?? none}`
	};
}
