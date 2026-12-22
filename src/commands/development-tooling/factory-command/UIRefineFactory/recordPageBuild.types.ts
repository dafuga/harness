/** What one page build or refine run hands to its record. */
export interface PageBuildRun {
	page: string;
	item: string;
	path: 'refine' | 'build';
	status: 'landed' | 'review' | 'stopped';
	reason: string;
	startedAt: string;
	startCommit: string;
	bestCommit: string | null;
	plan: {
		kind: 'page' | 'component' | 'factory' | 'module';
		name: string;
		action: 'reuse' | 'refine' | 'build';
		file: string | null;
	}[];
	/** Parts whose files a kept round changed. */
	changedParts: string[];
	/** Full SHAs the command itself made and kept; any other commit on the page is a hand edit. */
	commandCommits: string[];
	rounds: number;
	modelCalls: { parts: string[]; seconds: number }[] | null;
	/** Subscription allowance, not money. */
	costUsd: number;
	elapsedMs: number;
	/** Seconds by stage. */
	stages: Record<string, number> | null;
	cases: {
		part: string;
		state: string;
		viewport: string;
		match: number | null;
		target: number;
		passed: boolean;
	}[];
	faults: string[];
}

/** A number that is not known is null with the reason, never 0. */
export type Measured = { value: number } | { value: null; reason: string };

export type MeasureName =
	| 'commandShare'
	| 'handEditsPerPart'
	| 'reusedShare'
	| 'modelSecondsPerPart'
	| 'totalSecondsPerPart'
	| 'faultsPerPart';

export interface PageBuildRecord extends PageBuildRun {
	measures: Record<MeasureName, Measured>;
}

export interface Worse {
	measure: MeasureName | 'target';
	cause: string;
}
