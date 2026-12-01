// @harness-uid u_h2cj5iwl23
import type { StepOutcome } from './stepCase';
import type { CheckCause, CheckScore } from './stepScore.types';

/** The cause a failed check gets from the shared tester's verdict on it. */
export function causeOf(verdict: string): CheckCause {
	if (verdict === 'contract-defect') return 'check';
	return verdict === 'not-expressible' ? 'undecided' : 'code';
}

/**
 * True for a failed check the implementer can repair: one a judge decided against its code. A check
 * with no recorded cause comes from a test run, which is a decision. No change to the code decides
 * an undecided check or mends a defective row, so those never go back to the model.
 */
export function repairable(outcome: Pick<StepOutcome, 'ok' | 'cause'>): boolean {
	return !outcome.ok && (outcome.cause ?? 'code') === 'code';
}

/** Count the checks a judge decided, so the implementer is scored on those alone. */
export function checkScore(
	outcomes: Pick<StepOutcome, 'ok' | 'cause' | 'timedOut'>[],
	assembly?: string
): CheckScore {
	const failedCauses: Record<CheckCause, number> = { code: 0, undecided: 0, check: 0 };
	for (const outcome of outcomes) if (!outcome.ok) failedCauses[outcome.cause ?? 'code']++;
	const decidedPassed = outcomes.filter((outcome) => outcome.ok).length;
	const decided = decidedPassed + failedCauses.code;
	return {
		decided,
		decidedPassed,
		passOfDecided: decided ? decidedPassed === decided && !assembly : null,
		failedCauses,
		timedOut: outcomes.filter((outcome) => !outcome.ok && outcome.timedOut).length
	};
}

/** A failed check as a unit's result file keeps it: what failed, why, and the check itself. */
export function failedCheck({ name, cause, diagnostic, body }: StepOutcome) {
	return { name, cause, diagnostic, body };
}
