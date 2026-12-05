// @harness-uid u_kw7hf3onif
import type { HostDriftRead } from './designHostDrift.types';

/**
 * What the contract stage read for the rows it fixed: the blob of the approved desktop artboard,
 * the size it was rendered at, and of how many elements the look and style were read.
 */
export interface LookRead {
	blob: string;
	viewport: { width: number; height: number };
	elements: number;
	/** How the plan numbered and measured its elements: the scheme the drift check read them by. */
	scheme?: string;
	/** Text another host's fonts drew wider, allowed rather than called moved. */
	hostDrift?: HostDriftRead;
}

/** Rows that say what was read for them. Rows without the record prove nothing: no part passes. */
export interface ReadRows {
	read?: LookRead;
}

/** What a contract stage is told of its build: the project it writes into, the parts selected. */
export interface JudgeScope {
	/** The page target: names the project whose theme the colours are named from. */
	target?: string;
	/** Plan names selected with `--parts`: the gates then weigh these and the parts they use. */
	parts?: string[];
}

/** What the gates found in parts a run of selected parts leaves out: one plain note a gate. */
export interface JudgeNotes {
	notes?: string[];
}
