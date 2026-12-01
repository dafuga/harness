// @harness-uid u_h2cj5iwl23
import type { StepOutcome } from './stepCase';

/** What one implement round is kept from: where, which files, and how its checks went. */
export interface RoundInput {
	/** The unit's folder under `implemented`; the round goes in `round-<n>` inside it. */
	saved: string;
	cwd: string;
	files: string[];
	/** 0 is the first writing; each repair round adds one. */
	round: number;
	outcomes: StepOutcome[];
	assembly?: string;
	/** The outcomes of the round before, to tell a check that stays failed from one that broke. */
	before?: StepOutcome[];
}

/** The `implement-round` entry of events.ndjson. */
export interface RoundEvent {
	event: 'implement-round';
	round: number;
	/** How many checks did not pass. */
	failed: number;
	passed: number;
	failedChecks: { name: string; cause?: string }[];
	/** Failed in this round and in the round before. */
	stuck: string[];
	/** Passed in the round before and failed in this one. */
	regressed: string[];
	/** Where the round's code and diagnostics are kept. */
	kept: string;
}
