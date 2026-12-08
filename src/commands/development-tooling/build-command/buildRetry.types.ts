// @harness-uid u_kw7hf3onif
import type { ModuleTaskWorkerService } from '../../../services/agents-providers/ModuleTaskWorkerService';

/** One model turn of a worker run, as far as its cost goes: the priced usage of its task record. */
export interface SpentTurn {
	apiCost?: { usd?: number | null; minimumUsd?: number | null; maximumUsd?: number | null };
}

/** What one foreground worker run came back with. */
export type Worked = Awaited<ReturnType<ModuleTaskWorkerService['once']>>;

/**
 * The least and the most a worker run can have cost, when a CLI of it printed no cost (it was
 * stopped): the tokens that turn recorded, priced at the standard rates. On a worker outcome and
 * on the code row of its round it marks `costUsd` as an estimate: the top of this range.
 */
export interface CostRange {
	minimumUsd: number;
	maximumUsd: number;
}

export interface WorkerOutcome {
	status: string;
	error?: string;
	checkpoint?: string;
	model?: string;
	/** What the run spent: the cost its CLI printed or, with a range, the top of that range. */
	costUsd: number;
	costRangeUsd?: CostRange;
	checkPassed: boolean;
	/** Judged coder turns the run spent; absent when a turn ran and was never judged. */
	turns?: number;
	/** Admission wait before the worker started, recorded separately from work time. */
	queuedMinutes?: number;
}
