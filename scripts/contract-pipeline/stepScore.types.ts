// @harness-uid u_h2cj5iwl23
/**
 * Why a contract check did not pass. `code`: a judge decided the check and refused the new code;
 * its data or test was proven on the existing code, so the difference is in the new code or in what
 * the prompt showed. `undecided`: nothing decided it (the tester cannot express it, the row has no
 * data, or the tester did not run). `check`: the tester reports the row itself as a contract defect.
 * A check whose tester run was stopped at its limit twice is `code` too, marked `timedOut`: most
 * likely the new code never finishes.
 */
export type CheckCause = 'code' | 'undecided' | 'check';

/** The implementer's score, apart from tester and data problems. */
export interface CheckScore {
	/** Checks a judge decided: passed, or failed with cause `code`. */
	decided: number;
	decidedPassed: number;
	/** Every decided check passed; null when no check was decided. */
	passOfDecided: boolean | null;
	failedCauses: Record<CheckCause, number>;
	/** Failed checks whose tester run was stopped at its limit twice; they are among `failedCauses.code`. */
	timedOut: number;
}
