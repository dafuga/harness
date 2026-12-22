// @harness-uid u_ixskrqcohr
export interface KeepItem {
	id: string;
	dependsOn: readonly string[];
	/** Hash of what the item must do: its contract and tests, or its approved plan part. */
	promise: string;
}

/** What an earlier run saved about an item. */
export interface KeepRecord {
	id: string;
	status: string;
	promise: string;
	/** Hash of what was built. */
	result: string;
}

export interface ChooseKeptSettings {
	/** Whether a need that is built again under the same promise also rebuilds what needs it. */
	rerunDependents: boolean;
}

export type RunReason =
	| 'new'
	| 'not-finished'
	| 'failed'
	| 'contract-changed'
	| 'result-changed'
	| 'result-missing'
	| 'needs-changed-item'
	| 'needs-rebuilt-item';

export interface KeepChoice {
	keep: string[];
	run: { id: string; why: RunReason }[];
	/** Kept items that need an item built again: test them once more. */
	recheck: string[];
}

/** Reads the hash of what stands there now; null when nothing does. */
export type CheckResult = (id: string) => string | null | Promise<string | null>;
