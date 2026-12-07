// @harness-uid u_kw7hf3onif
import { judgeFault } from './buildFailureSort';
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

/**
 * Pure: the rounds of a part that failed on real rows. A round is a worker's row with the tester
 * rows up to the next worker's row; one that only waited, or was never judged, has none to count.
 */
export function realRowRounds(stages: TaskBuildStage[]): number {
	const starts = stages.flatMap((row, at) => (row.stage === 'code' ? [at] : []));
	return starts.filter((at, index) => {
		const judged = stages.slice(at, starts[index + 1]).filter((row) => row.stage === 'tester');
		return failedRows(judged.at(-1));
	}).length;
}

/**
 * Pure: who writes the part's next round in place of the build's coder: the fallback coder, once
 * the default coder failed the part on real rows often enough. A coder the caller named, or any
 * other than the default, is never replaced.
 */
export function roundCoder(
	build: Pick<TaskBuild, 'codeModel' | 'coderNamed'>,
	part: Pick<BuildPart, 'stages'>
): RoundCoder | undefined {
	if (build.coderNamed || build.codeModel !== commandModel) return undefined;
	if (realRowRounds(part.stages) < fallbackCoder.afterRounds) return undefined;
	return { model: fallbackCoder.model, intelligence: fallbackCoder.intelligence };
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
