// @harness-uid u_h2cj5iwl23
import type { StepTaskOptions } from './stepTask';

export type Verdict = 'proven' | 'refused' | 'contract-defect' | 'not-expressible' | 'timeout';
export interface TesterRow {
	caseId: string;
	verdict: Verdict;
	reason: string;
	stage?: string;
}
export interface ContractRow {
	caseId: string;
	title?: string;
	[field: string]: unknown;
}

/** What one run of the shared tester gave: its verdict rows, or why there are none. */
export interface TesterRun {
	rows?: TesterRow[];
	/** Why the run gave no verdicts. */
	error?: string;
	/** The run was still there at its limit and was stopped. */
	stopped?: boolean;
}

/** One run of the shared tester for one unit. */
export type TesterRunner = (cwd: string, tasks: string, unit: string) => TesterRun;

/** What the tester gave after at most two runs. */
export interface TesterVerdicts extends TesterRun {
	/** The run was stopped at its limit, run once more and stopped at its limit again. */
	stoppedTwice: boolean;
}

/** The step options a judging reads; a test names its own tester in place of the real one. */
export type JudgeOptions = StepTaskOptions & { tester?: TesterRunner };

/** Who decided the contract checks of one unit. */
export interface Judged {
	/** Checks the shared tester gave a verdict on. */
	tester: number;
	/** Checks the shared tester could not decide, decided by the frozen fallback test. */
	fallback: string[];
	/** Checks nothing decided. */
	undecided: string[];
}
