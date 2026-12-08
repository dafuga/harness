// @harness-uid u_kw7hf3onif
import { judgeFault } from './buildFailureSort';
import { stoppedAtCallLimit } from './buildInfraRetry';
import { rowTurns } from './buildPartSteps';
import { stepTurns } from './buildRetry';
import type { RoundCoder, Turns } from './buildRoundCoder.types';
import type { BuildPart, TaskBuild, TaskBuildStage } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import { commandModel, fallbackCoder } from './commandModelRoute';

/** How the shared tester's verdict starts in a receipt row when it names a failing row. */
const failingRow = /^judge [0-9a-f]+: (?:In the \S+ theme: )?\S+ expected /;

/**
 * The tester judged what the worker wrote and named a failing row. Not so: a verdict of another
 * judge, no verdict, a fault of the tester or its computer, a look the plan did not read (its
 * verdict names no row), a broken user, or the last rung's contract row.
 */
const failedRows = (row?: TaskBuildStage) =>
	row?.result === 'fail' &&
	row.actor === 'harness part tester' &&
	row.cause === 'code' &&
	failingRow.test(row.detail) &&
	!judgeFault(row.detail);

/** A part's rounds: each worker's row with the tester rows up to the next worker's row. */
function rounds(stages: TaskBuildStage[]) {
	const starts = stages.flatMap((row, at) => (row.stage === 'code' ? [at] : []));
	return starts.map((at, index) => ({
		code: stages[at],
		judged: stages.slice(at, starts[index + 1]).filter((row) => row.stage === 'tester')
	}));
}

/**
 * Pure: the rounds of a part that failed on real rows, stopped at a limit first or not. One that
 * only waited, or was never judged, has no tester row to count.
 */
export const realRowRounds = (stages: TaskBuildStage[]): number =>
	rounds(stages).filter(({ judged }) => failedRows(judged.at(-1))).length;

/**
 * Pure: what a worker's turn fails with when the build stops it at its part limit. The one place
 * that holds the words: the work port says them and the rounds below are read by them.
 */
export const partLimitStop = (minutes: number | string) =>
	`stopped at the ${minutes} min part limit`;

const partLimitOverrun = new RegExp(`^(?:worker failed:\\s*)?${partLimitStop('[\\d.]+')}$`);

/** A worker's row says exactly that a wall limit stopped it: its CLI call's (#1402) or the part's. */
const stoppedAtLimit = (words: string) =>
	stoppedAtCallLimit(words) || partLimitOverrun.test(words.trim());

/**
 * Pure: the rounds of a part whose worker was stopped at a wall limit while it worked: the row
 * spent a turn of the part, its cause is the code's and its words are exactly that stop. What the
 * worker left may have been judged afterwards: failing on real rows, the round is a stopped one
 * all the same (#1425). Not so: a call that printed nothing (stopped sooner, in other words, and
 * run again free), a wait at the gate, a provider or quota refusal, a limit that ran out before
 * the worker took a turn, or a round whose judging named no failing row: a fault of the tester,
 * its computer or the contract.
 */
export const stoppedRounds = (stages: TaskBuildStage[]): number =>
	rounds(stages).filter(
		({ code, judged }) =>
			(!judged.length || failedRows(judged.at(-1))) &&
			code.result === 'fail' &&
			code.cause === 'code' &&
			rowTurns(code) > 0 &&
			stoppedAtLimit(code.detail)
	).length;

/**
 * Pure: who writes the part's next round in place of the build's coder: the fallback coder, once
 * the default coder was stopped at the limit of its call or of the part in one round (#1425), or
 * failed on real rows in two. After one round that ran to its end and failed on real rows the
 * default coder writes again. A coder the caller named, or any other than the default, is never
 * replaced.
 */
export function roundCoder(
	build: Pick<TaskBuild, 'codeModel' | 'coderNamed'>,
	{ stages }: Pick<BuildPart, 'stages'>
): RoundCoder | undefined {
	if (build.coderNamed || build.codeModel !== commandModel) return undefined;
	const { model, intelligence, afterStoppedRounds, afterFailedRounds } = fallbackCoder;
	const stopped = stoppedRounds(stages) >= afterStoppedRounds;
	if (!stopped && realRowRounds(stages) < afterFailedRounds) return undefined;
	return { model, intelligence };
}

/** Pure: the model that wrote each round of these rows, in order; undefined when none wrote. */
export function roundCoders(rows: TaskBuildStage[]): string | undefined {
	const runs: [string, number][] = [];
	for (const { actor } of rows.filter((row) => row.stage === 'code' && rowTurns(row) > 0)) {
		if (runs.at(-1)?.[0] === actor) runs.at(-1)![1]++;
		else runs.push([actor, 1]);
	}
	if (runs.length < 2) return runs[0]?.[0];
	return runs.map(([actor, rounds]) => (rounds > 1 ? `${actor} x${rounds}` : actor)).join(', ');
}

/** One worker run of the part by the coder of its round, named when the worker reports none. */
export async function roundWork({ build, ports }: TaskRun, part: BuildPart) {
	const coder = roundCoder(build, part);
	const turns = coder ? { turns: stepTurns, coder } : stepTurns;
	const worked = await ports.work(build.worker, part.module!, [part.test], turns);
	return coder && !worked.model ? { ...worked, model: coder.model } : worked;
}

/** Pure: what a worker run was asked for, as the worker service takes it. */
export const askedTurns = (turns?: Turns) =>
	typeof turns === 'object'
		? { checkRounds: turns.turns, coder: turns.coder }
		: { checkRounds: turns };
