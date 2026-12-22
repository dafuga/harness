// @harness-uid u_t5mq2vhc7n
export interface TimeLineSettings {
	/** Which stage a measured name counts for. A name that is not listed counts as `other`. */
	stages: Readonly<Record<string, string>>;
	/** Target in seconds per kind of run. */
	targets: Readonly<Record<string, number>>;
}

/** One measured piece of a run. Pieces may lie inside each other. */
export interface TimeSpan {
	name: string;
	startMs: number;
	elapsedMs: number;
	/** The factory step or part it belongs to. */
	unit?: string;
}

export interface TimeLineRun {
	at: string;
	item: string | null;
	kind: string;
	what: string;
	host: 'mac' | 'nuc' | 'both';
	workers: number | null;
	totalMs: number;
	spans: readonly TimeSpan[];
	units: readonly { unit: string; ms: number; reused: boolean }[];
	result: 'pass' | 'fail' | 'review' | 'stopped';
}

export interface TimeLine {
	at: string;
	item: string | null;
	kind: string;
	what: string;
	host: string;
	workers: number | null;
	units: number;
	reused: number;
	total_s: number;
	/** Every moment counts once, so these add up to the total. */
	stages: Record<string, number>;
	slowest: { unit: string; s: number }[];
	result: string;
	/** Only when the run took longer than its target. */
	over_target?: { target_s: number; slowest_stage: string };
}
