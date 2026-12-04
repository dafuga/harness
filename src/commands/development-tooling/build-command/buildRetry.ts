// @harness-uid u_kw7hf3onif
import type { BuildCause, BuildPart, TaskBuildStage, WorkerOutcome } from './buildTask.types';

/** A part's first judged coder turn and at most one retry, across a build and every continue. */
export const maxPartTurns = 2;

/** A paid code row from before turns were recorded counts as one; a lost network spends none. */
const rowTurns = (row: TaskBuildStage) =>
	row.turns ?? (row.costUsd > 0 && row.cause !== 'infra' ? 1 : 0);

/** Pure: the judged coder turns a part has spent. */
export const turnsSpent = (part: Pick<BuildPart, 'stages'>) =>
	part.stages.filter((row) => row.stage === 'code').reduce((sum, row) => sum + rowTurns(row), 0);

/** Pure: the judged coder turns a part may still take. */
export const turnsLeft = (part: Pick<BuildPart, 'stages'>) =>
	Math.max(0, maxPartTurns - turnsSpent(part));

/** Pure: what one worker run spent. A worker that never reported its rounds took one turn. */
export const turnsTaken = (outcome: WorkerOutcome, cause?: BuildCause) =>
	outcome.turns ?? (cause === 'infra' || cause === 'auth' ? 0 : 1);

/** Pure: the turns a worker reports. One that ran and was never judged leaves the count open. */
export function judgedTurns(rounds: number, executions: number) {
	if (rounds > 0) return rounds;
	return executions > 0 ? undefined : 0;
}
