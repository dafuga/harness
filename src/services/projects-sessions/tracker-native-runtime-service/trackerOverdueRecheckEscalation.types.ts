import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** Item fields the overdue recheck reads; extra columns are ignored. */
export interface EscalationItemRow {
	id: string;
	status: string | null;
	owner?: string | null;
	blocked_owner?: string | null;
	blocked_on?: string | null;
	blocked_reason?: string | null;
	blocked_recheck_at?: string | null;
	blocked_approval?: string | null;
	needs_daniel?: number | boolean | null;
	resolved?: number | boolean | null;
	review_status?: string | null;
	chief_review?: string | null;
	schedule_off?: number | string | null;
	schedule_never?: number | string | null;
	schedule_hold_reason?: string | null;
	legacy_adapter_manual?: number | null;
	clocks?: string | null;
	created_at?: string | null;
	updated_at?: string | null;
}

export interface EscalationSource {
	alert: TrackerWatchdogAlert;
	key: string;
	deadline: number;
	/** Planned waits escalate to their wait owner; unexplained idleness to Chief of Staff. */
	owner: string;
	planned: boolean;
	/** Named backup for a missed recheck on unexplained idleness. */
	backup?: string;
}
