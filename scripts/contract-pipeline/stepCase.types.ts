// @harness-uid u_h2cj5iwl23
import type { StepSkeleton } from './stepAssemble';
import type { StepAsk } from './stepAsk';
import type { StepCheck } from './stepCheck';
import type { StepRow } from './stepPrompts';
import type { RowRevision } from './stepRowRepair';
import type { CheckCause } from './stepScore.types';

export interface CaseOptions {
	cwd: string;
	testPath: string;
	rows: StepRow[];
	skeleton: StepSkeleton;
	ask: StepAsk;
	/** The contract author. When set, a row that fails the same way twice stops and goes back to it. */
	repair?: StepAsk;
	check: StepCheck;
	signal: AbortSignal;
	record?: (event: Record<string, unknown>) => void;
}

export interface StepOutcome {
	name: string;
	ok: boolean;
	attempts: number;
	imports: string[];
	body: string;
	diagnostic?: string;
	/** Why a failed check failed, when a judge of the implement step said so. */
	cause?: CheckCause;
	/** Its tester run was stopped at the limit twice, so it has no verdict: it fails with cause `code`. */
	timedOut?: boolean;
	/** Two runs in a row failed the same way: more tries of the same row are not expected to help. */
	stuck?: boolean;
	/** The contract author corrected this row after the runs showed it could not be proven as written. */
	revised?: RowRevision;
}

export type CaseExample = { name: string; body: string };
export type CaseStart = {
	from?: StepOutcome;
	examples?: CaseExample[];
	tries: number;
	/** Keep the attempt count of `from` but start without its failure: the row itself changed. */
	fresh?: boolean;
};
