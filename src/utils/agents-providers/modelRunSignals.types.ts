import type { TrackerTaskDifficulty } from './trackerAbRouting.types';

export type ScorecardTaskKind = 'command-fix' | 'check' | 'landing' | 'map' | 'other';

export interface SignalTokenCounts {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	total: number;
	source: 'run' | 'transcript' | 'none';
}

export interface TrackerSignalRunInput {
	id: number;
	node?: string | null;
	item_id: string;
	attempt?: number | null;
	rung?: string | null;
	cli?: string | null;
	model: string;
	effort?: string | null;
	kind?: string | null;
	task_type?: string | null;
	ab_arm?: string | null;
	task_difficulty?: string | null;
	first_try_pass?: number | boolean | null;
	active_ms?: number | null;
	waiting_ms?: number | null;
	est_quota_pct?: number | null;
	state: string;
	outcome?: string | null;
	failure_reason?: string | null;
	queued_at?: number | null;
	started_at?: number | null;
	ended_at?: number | null;
	activity_at?: number | null;
	escalated_from?: number | null;
	input_tokens?: number | null;
	output_tokens?: number | null;
	cache_read_tokens?: number | null;
	cache_write_tokens?: number | null;
	cost_usd?: number | null;
	session_name?: string | null;
	session_id?: string | null;
}

export interface TrackerSignalItemNote {
	at?: string;
	text: string;
}

export interface TrackerSignalItemInput {
	id: string;
	title?: string | null;
	kind?: string | null;
	task_type?: string | null;
	status?: string | null;
	notes_log?: readonly TrackerSignalItemNote[];
}

export interface RawTranscriptTokens {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

export interface CollectRunSignalsInput {
	runs: readonly TrackerSignalRunInput[];
	items?: readonly TrackerSignalItemInput[];
	transcriptTokensByRun?: ReadonlyMap<string, RawTranscriptTokens>;
	quotaWeights?: Readonly<Record<string, number>>;
	now?: number;
}

/** Per-run signal record shared by model scorecard (2sn0e6) and auto-escalation (s02jqc). */
export interface ModelRunSignal {
	runId: number;
	node: string;
	itemId: string;
	attempt: number;
	model: string;
	effort: string | null;
	modelKey: string;
	rung: string;
	difficulty: TrackerTaskDifficulty;
	taskKind: ScorecardTaskKind;
	abArm: string | null;
	tokens: SignalTokenCounts;
	estQuotaPct: number | null;
	costUsd: number | null;
	state: string;
	outcome: string | null;
	firstTryPass: boolean | null;
	queuedAt: number;
	startedAt: number | null;
	endedAt: number | null;
	activeMs: number | null;
	waitingMs: number | null;
	timeToDoneMs: number | null;
	idleMs: number | null;
	notDoneRunCount: number;
	escalatedFrom: number | null;
}

export interface QuotaLogSample {
	at: number;
	provider: string;
	weeklyPctLeft: number;
}

export interface QuotaIntervalTokens {
	start: number;
	end: number;
	tokensByModel: Readonly<Record<string, number | undefined>>;
}

export interface QuotaWeightFit {
	weights: Record<string, number>;
	intervalsUsed: number;
	r2: number | null;
	limitations: string[];
}
