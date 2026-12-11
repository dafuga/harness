// @harness-uid u_gs5pnxnxt4
import type { TrackerModelRung } from './parseTrackerModelSpec.types';

/** A recorded model quality incident replicated through the Tracker operation log. */
export interface TrackerModelIncident {
	id: string;
	item_id: string;
	run_id: number | null;
	computer: string;
	rung: string;
	model: string;
	effort: string | null;
	kind: string;
	task_type: string | null;
	summary: string;
	reported_by: string;
	reported_at: string;
}

export interface TrackerModelIncidentSkipOptions {
	kind: string;
	incidents?: readonly TrackerModelIncident[];
	fallbackSteps?: readonly TrackerModelRung[];
}

export interface TrackerModelIncidentSkipResult {
	rung: TrackerModelRung;
	skipped: TrackerModelRung[];
	why: string | null;
}
