// @harness-uid u_szxopbipjl
export type TimingLabel =
	| 'prototype'
	| 'selection'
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

export type Phase = TimingLabel | 'step';

export interface Span {
	phase: Phase;
	startMs: number;
	elapsedMs: number;
	part?: string;
	round?: number;
	failed: boolean;
}
