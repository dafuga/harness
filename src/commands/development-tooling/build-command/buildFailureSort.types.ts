// @harness-uid u_kw7hf3onif
import type { BuildPartKind } from './buildPartKind.types';
import type { TaskBuildStage } from './buildTask.types';
import type { EyeVerdict } from './part-tester/partEyeReview.types';
import type { RowFailure } from './part-tester/partTester.types';

/** The kind a failed part's last verdict names, as the Spent rules of the build tell them apart. */
export type FailureKind =
	| 'tester'
	| 'host'
	| 'visual'
	| 'contract'
	| 'plan'
	| 'reuse'
	| 'oversized'
	| 'real'
	| 'unsorted';

/** What the build does about a failed part. */
export type FailureAction = 'rejudge' | 'adopt' | 'split' | 'variant-request' | 'escalate';

/** One stored failure, as much of it as the sorting reads. */
export interface FailureFacts {
	kind: BuildPartKind;
	stages: TaskBuildStage[];
	/** A worker turn left a candidate that can be judged again. */
	candidate: boolean;
	/** The different kinds of control the contract rows of the part ask for. */
	controls: string[];
	/** The tester's report on the last verdict; absent when the last row is no tester row. */
	report?: { failures: Pick<RowFailure, 'check' | 'expected' | 'seen'>[]; eye?: EyeVerdict };
}

export interface FailureSort {
	/** The build rule that decided, as `harness info build-rules` names it. */
	rule: `Spent ${2 | 3 | 4 | 5 | 6 | 7 | 8}`;
	kind: FailureKind;
	action: FailureAction;
	/** What in the evidence decided it, in a few words. */
	why: string;
}

/** What acting on one failed part left: it runs again, it now passes, settled or not handed over. */
export type Acted = 'again' | 'passed' | 'done' | 'lost';

/** What the receipt keeps of a failed part's sorting. */
export interface SortedFailure extends FailureSort {
	/** The part's stage rows when its action was done: the same failure is acted on once. */
	rows?: number;
	/** The part's one free rejudge is used: it is never given a second. */
	freeUsed?: true;
}

export interface SortedPart {
	sorted?: SortedFailure;
}
