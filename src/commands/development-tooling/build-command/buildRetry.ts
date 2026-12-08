// @harness-uid u_kw7hf3onif
import { rowTurns, stepsLeft } from './buildPartSteps';
import type { CostRange, SpentTurn } from './buildRetry.types';
import type { BuildCause, BuildPart, WorkerOutcome } from './buildTask.types';

/** The judged coder turns one ladder step takes: the first turn and one repair in the same session. */
export const stepTurns = 2;

/** Pure: the judged coder turns a part has spent. */
export const turnsSpent = (part: Pick<BuildPart, 'stages'>) =>
	part.stages.filter((row) => row.stage === 'code').reduce((sum, row) => sum + rowTurns(row), 0);

/** Pure: the ladder steps a part may still take; every one is a Haiku max write. */
export const turnsLeft = (part: Pick<BuildPart, 'stages'>) => stepsLeft(part);

/** Pure: what one worker run spent. A worker that never reported its rounds took one turn. */
export const turnsTaken = (outcome: WorkerOutcome, cause?: BuildCause) =>
	outcome.turns ?? (cause === 'infra' || cause === 'auth' ? 0 : 1);

/** Pure: the turns a worker reports. One that ran and was never judged leaves the count open. */
export function judgedTurns(rounds: number, executions: number) {
	if (rounds > 0) return rounds;
	return executions > 0 ? undefined : 0;
}

/**
 * Pure: what the turns of one worker run cost, however each ended. A turn whose CLI printed its
 * cost counts that. A stopped turn prints none: it counts the most its recorded tokens can have
 * cost, never nothing, and the run's cost is then an estimate that carries its range.
 */
export function roundCost(turns: SpentTurn[]): { costUsd: number; costRangeUsd?: CostRange } {
	const sum = (bound: 'minimumUsd' | 'maximumUsd') =>
		turns.reduce((total, { apiCost }) => total + (apiCost?.usd ?? apiCost?.[bound] ?? 0), 0);
	const costUsd = sum('maximumUsd');
	const estimated = turns.some(
		({ apiCost }) => apiCost?.usd == null && apiCost?.maximumUsd != null
	);
	if (!estimated) return { costUsd };
	return { costUsd, costRangeUsd: { minimumUsd: sum('minimumUsd'), maximumUsd: costUsd } };
}
