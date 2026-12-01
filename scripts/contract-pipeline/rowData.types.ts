// @harness-uid u_h2cj5iwl23
import type { PipelineAdapters } from './pipeline.types';
import type { Candidate, DataRow, LoadedDoc } from './rowDataTasks';
import type { testerRows } from './stepTester';

type Verdicts = ReturnType<typeof testerRows>;
export type Verdict = Exclude<Verdicts, string>[number];
/** The shared tester's verdict per row of one unit, or the text of why it could not run. */
export type Tester = (cwd: string, tasks: string, unit: string) => Verdicts | Promise<Verdicts>;
/** The step machinery's names for the two models: the contract author's and the cheap builder's. */
export type RowDataStage = 'build-sonnet' | 'build';

export interface RowDataOptions {
	cwd: string;
	out: string;
	signal: AbortSignal;
	/** The tester's format documentation, as it goes into the prompt. */
	formats: string;
	stage?: RowDataStage;
	effort?: 'low' | 'medium';
	/** How many times an unproven row goes back with the tester's reason, after its first answer. */
	rounds?: number;
	/** No new round starts for a unit after this many seconds (default 180). */
	unitSeconds?: number;
	callBudget?: number;
	adapters?: Pick<PipelineAdapters, 'model'>;
	tester?: Tester;
}

export interface UnitRowData {
	unit: string;
	file?: string;
	rows: number;
	/** Rows that came in with data. */
	hadData: number;
	/** Rows that go out with data this stage wrote and the tester proved. */
	written: number;
	proven: number;
	/** Rows that go out without data, each with the last answer about it. */
	unproven: { caseId: string; reason: string }[];
	/** Unproven rows whose own incoming data was removed. */
	dropped: string[];
	/** Reply entries that were not used. */
	ignored: string[];
	calls: number;
	costUsd: number;
	seconds: number;
	error?: string;
}

/** One row while the stage works on it. */
export interface Slot {
	caseId: string;
	row: DataRow;
	hadData: boolean;
	candidate?: Candidate;
	/** The candidate came from the model, not from the incoming row. */
	written: boolean;
	proven: boolean;
	/** The last answer about the row while it is not proven: the tester's, or why a reply gave no data. */
	reason?: string;
}
export interface UnitRun {
	options: RowDataOptions;
	loaded: LoadedDoc;
	slots: Slot[];
	ignored: string[];
	round: number;
}
