// @harness-uid u_gs5pnxnxt4
import type { TrackerTaskRoute, TrackerTaskSize } from './classifyTrackerTask.types';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerTaskKind, TrackerTaskType } from './classifyTrackerTask.types';
import type { TrackerModelEvidence } from './trackerEscalation.types';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';
import type { TrackerModelIncident } from './trackerModelIncident.types';

export type TrackerModelHistory = Partial<Record<string, { ok: number; fail: number }>>;

export interface TrackerAllowanceOrder {
	partner: boolean;
	codex: boolean;
	claude: boolean;
	gemini: boolean;
}

export interface TrackerModelSelectionOptions {
	allowanceOrder?: TrackerAllowanceOrder;
	cfg?: TrackerLadderConfig;
	history?: TrackerModelHistory;
	/** Epoch milliseconds that select the routing table; defaults to the current time. */
	now?: number;
	/** The operator's Claude preference: automatic and Codex choices go to Claude before this. */
	claudePreferredUntil?: string;
	/** The operator's Gemini preference: automatic and Codex choices go to Neon medium before this. */
	geminiPreferredUntil?: string;
	/** True when Gemini is unavailable on this host so prefer-gemini falls back to Claude. */
	geminiPreferredFallback?: boolean;
	/** True when Codex weekly/session quota is at 100%; refuses Codex and reroutes to preferred provider. */
	codexExhausted?: boolean;
	/** The coordinator, design and deploy models model-status.md names. */
	taskTable?: TrackerTaskTable;
	/** Failed attempts and quality incidents on this item; they climb and escalate the route. */
	evidence?: TrackerModelEvidence;
	/** Replicated model quality incidents; automatic picks and retries skip matching model+effort for the same kind. */
	qualityIncidents?: readonly TrackerModelIncident[];
	/** The Gemini route supported by the receiving host and its current policy. */
	geminiPlacement?: 'simple' | 'overflow' | 'neon';
	/** Use the Claude fallback while the Neon default and Codex are both held. */
	geminiClaudeFallback?: boolean;
	/** When that preference began. A model named on an item since then is kept. */
	claudePreferredSince?: number;
}

export type TrackerRetryOptions = Omit<TrackerModelSelectionOptions, 'history'>;

export interface TrackerModelSelection {
	rung: TrackerModelRung;
	kind: TrackerTaskKind;
	reason: string;
	taskType: TrackerTaskType;
}

export interface TrackerRetryRun {
	rung: string;
	model: string;
	effort?: string | null;
	pinned?: boolean | number | null;
}

export interface TrackerRouteContext {
	cfg?: TrackerLadderConfig;
	/** The coordinator, design and deploy models model-status.md names. */
	table?: TrackerTaskTable;
	claudeOnly?: boolean;
	geminiPreferredFallback?: boolean;
}

export interface ClaudeRoute {
	steps: TrackerModelRung[];
	why: string;
}

export interface PinContext {
	route: TrackerTaskRoute;
	restrictions: string[];
	claude: boolean;
}

export type SelectionContext = PinContext & {
	allowanceOrder?: TrackerAllowanceOrder;
	kind: TrackerTaskKind;
	size: TrackerTaskSize;
	preferred?: string;
	geminiPreferred?: string;
	geminiPreferredFallback?: boolean;
	codexExhausted?: boolean;
	cfg?: TrackerLadderConfig;
	table?: TrackerTaskTable;
	geminiPlacement?: TrackerModelSelectionOptions['geminiPlacement'];
	geminiClaudeFallback?: boolean;
	/** When the preference began. */
	since?: number;
};

/** A model chosen before the launch: a scheduled pick, a queued retry or a handoff. */
export interface TrackerEarlierChoice {
	cli: string;
	model: string;
	effort?: string | null;
}

export interface PinReplacementContext {
	since?: number;
	ladder: TrackerModelRung[];
}
