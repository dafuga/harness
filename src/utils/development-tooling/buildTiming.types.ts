export type Phase =
	| 'step'
	| 'selection'
	| 'prototype'
	| 'pool'
	| 'capture'
	| 'score'
	| 'model'
	| 'edits'
	| 'units'
	| 'pr'
	| 'landing'
	| 'ci'
	| 'merge'
	| 'report'
	| 'queue'
	| 'memory';

export type Span = {
	phase: Phase;
	startMs: number;
	elapsedMs: number;
	part?: string;
	round?: number;
	failed: boolean;
};
