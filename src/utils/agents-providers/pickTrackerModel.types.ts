// @harness-uid u_gs5pnxnxt4
import type { TrackerTaskRoute, TrackerTaskSize } from './classifyTrackerTask.types';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type { TrackerTaskKind, TrackerTaskType } from './classifyTrackerTask.types';
import type { TrackerModelEvidence } from './trackerEscalation.types';
import type { TrackerModelItem } from './classifyTrackerTask.types';
import type { TrackerTaskTable } from './parseTrackerModelStatus.types';

/** The latest item answer is copied from Tracker's decision record, never from notes or a model pin. */
export interface TrackerNeonAnswer {
	answer?: string | null;
	answered_by?: string | null;
	chief_answer?: string | null;
	clocks?: string;
}

export type TrackerModelSelectionItem = TrackerModelItem & TrackerNeonAnswer;

export type TrackerModelHistory = Partial<Record<string, { ok: number; fail: number }>>;

export interface TrackerModelSelectionOptions {
	cfg?: TrackerLadderConfig;
	history?: TrackerModelHistory;
	/** Epoch milliseconds that select the routing table; defaults to the current time. */
	now?: number;
	/** The operator's Claude preference: automatic and Codex choices go to Claude before this. */
	claudePreferredUntil?: string;
	/** The coordinator, design and deploy models model-status.md names. */
	taskTable?: TrackerTaskTable;
	/** Failed attempts and quality incidents on this item; they climb and escalate the route. */
	evidence?: TrackerModelEvidence;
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
	neonHighApproved?: boolean;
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
	kind: TrackerTaskKind;
	neonHighApproved: boolean;
	size: TrackerTaskSize;
	preferred?: string;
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
