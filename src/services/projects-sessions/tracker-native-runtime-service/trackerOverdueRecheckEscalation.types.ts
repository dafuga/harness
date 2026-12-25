import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** Stored item columns the evidence reads; schedule fields feed `trackerScheduleHold`. */
export interface StoredItemRow {
	status: string;
	deleted: number;
	blocked_reason: string | null;
	schedule_off: string | null;
	schedule_never?: string | null;
	schedule_hold_reason?: string | null;
	clocks: string;
	created_at: string | null;
	updated_at: string | null;
}

export interface StoredNote {
	at: number;
	text: string;
}

export interface StoredRun {
	id: number;
	state: string;
	started_at: number | null;
	resumed_at: number | null;
}

/** Checkpoint, liveness, activity and hold evidence shown with a missed-recheck escalation. */
export interface MissedRecheckEvidence {
	checkpoint: StoredNote | undefined;
	lastActivity: StoredNote | undefined;
	liveness: string[];
	holdText: string;
}

export interface EscalationSource {
	alert: TrackerWatchdogAlert;
	key: string;
	deadline: number;
	evidence: MissedRecheckEvidence;
}
