// @harness-uid u_kw7hf3onif
import type { EyeModel, EyeReview } from './part-tester/partEyeReview.types';
import type { RowFailure } from './part-tester/partTester.types';

/** How a stored tier-1 fail ends a re-judge: it stays a fail, it flips to a pass, or neither. */
export type RejudgeOutcome = 'real' | 'too-strict' | 'not-reviewable';

/** One evidence bundle after the re-judge: what tier 1 held against the part and what the eye says. */
export interface RejudgeRow {
	/** The bundle folder, and its last two path names as a short label. */
	bundle: string;
	name: string;
	/** The build item the bundle's `failure.json` names, when it has one. */
	item?: string;
	part: string;
	kind: string;
	/** The stored tier-1 rows counted by check: "1 look, 1 picture". */
	kinds: string;
	outcome: RejudgeOutcome;
	/** The reviewer's reason, or why the bundle could not be reviewed. */
	reason: string;
	review?: EyeReview;
	/** The rows that still fail the part, and the tier-1 rows the eye review tolerated. */
	real: RowFailure[];
	tolerated: RowFailure[];
	/** The bundle's own pictures, for the flip sheet. */
	design: string;
	built: string;
}

/** What a re-judge adds up to. */
export interface RejudgeTotals {
	parts: number;
	real: number;
	tooStrict: number;
	notReviewable: number;
	/** Reviews a model was paid for in this run, and their cost; kept answers cost nothing. */
	paid: number;
	costUsd: number;
}

/** The options of `harness build eye-review`. */
export interface EyeRejudgeOptions {
	/** Folder for `results.json` and `flips.html`. */
	out?: string;
	/** Folder of kept answers: the same bundle is never paid for twice. */
	cache?: string;
	/** The reviewer as `model[:effort]`; always Claude Haiku at max effort, given or not. */
	model?: string;
	/** A disputed re-review. It is still Claude Haiku at max effort (`haiku:max` or bare); no stronger model. */
	disputed?: string | boolean;
	/** Show the reviewer the failed tier-1 rows; left out, it judges the pictures blind. */
	rows?: boolean;
	/** The most the run may spend on reviews, in USD; 1 unless given. */
	budgetUsd?: string;
	/** Mock mode: the fake reviews; a text names its answer (`real`, `too-strict`). */
	mock?: string | boolean;
}

/** Where a re-judge runs: its environment and the folder paths are resolved from. */
export interface RejudgePlace {
	env: Record<string, string | undefined>;
	cwd: string;
}

/** The file `results.json` of a re-judge. */
export interface RejudgeResults {
	reviewer: EyeModel & { mock?: boolean };
	totals: RejudgeTotals;
	rows: RejudgeRow[];
}
