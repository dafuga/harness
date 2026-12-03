// @harness-uid u_2ablsfz6w7
export type EvidenceCheckOutcome =
	| { ok: true }
	| { ok: false; verdict: 'refused' | 'not-expressible'; reason: string };

/**
 * An error observed in another realm (a child process or a page) whose class was checked there
 * against the real constructor. `classMatched` is null when that realm could not resolve the class.
 */
export interface CheckedErrorShape {
	checkedError: true;
	name: string;
	message: string;
	code?: unknown;
	classMatched: boolean | null;
}

export interface EvidenceOptions {
	/** Resolves an expected class name to its constructor (module export first, then built-in). */
	resolveClass?: (name: string) => unknown;
}

export type ThrowMatch = 'match' | 'mismatch' | 'unverifiable';
