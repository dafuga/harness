// @harness-uid u_lst54o5ptr
export type TrackerRunOutcome =
	| 'done'
	| 'failed'
	| 'rejected'
	| 'blocked'
	| 'timed_out'
	| 'abandoned';

export interface TrackerRunRow {
	node: string;
	id: number;
	item_id: string;
	state: 'queued' | 'running' | 'verifying' | 'observed' | 'finished';
	cli: string;
	model: string;
	rung: string;
	kind?: string | null;
	project?: string | null;
	outcome?: TrackerRunOutcome | null;
	auto_token?: string | null;
	attempt?: number | null;
	effort?: string | null;
	pinned?: boolean | number | null;
	started_at?: number | null;
	ended_at?: number | null;
	escalated_from?: number | null;
	redone_by?: string | null;
	idle_nudges?: number | null;
	input_tokens?: number | null;
	output_tokens?: number | null;
	cache_read_tokens?: number | null;
	cache_write_tokens?: number | null;
	cost_usd?: number | null;
}

export interface TrackerHistoryScope {
	kind?: string | null;
	project?: string | null;
}

/** One rung and kind rolled up from finished attempts, with its averages. */
export interface TrackerRunReportRow {
	rung: string;
	kind: string;
	runs: number;
	done: number;
	failed: number;
	blocked: number;
	other: number;
	redone: number;
	idle_nudges: number;
	cost: number;
	priced: number;
	ranged: number;
	min_cost: number;
	max_cost: number;
	timed: number;
	tokens: number;
	ms: number;
	success_rate: number | null;
	avg_cost_usd: number | null;
	cost_per_success_usd: number | null;
	avg_cost_range_usd: [number, number] | null;
	cost_per_success_range_usd: [number, number] | null;
	avg_minutes: number | null;
}
