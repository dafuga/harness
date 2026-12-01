// @harness-uid u_h2cj5iwl23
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

/** Who decided the contract checks of one unit. */
export interface Judged {
	/** Checks the shared tester gave a verdict on. */
	tester: number;
	/** Checks the shared tester could not decide, decided by the frozen fallback test. */
	fallback: string[];
	/** Checks nothing decided. */
	undecided: string[];
}
