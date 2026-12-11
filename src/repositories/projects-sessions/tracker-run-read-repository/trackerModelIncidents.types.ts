// @harness-uid u_lahmutfc24
export interface StoredIncidentRow {
	id: string;
	item_id: string;
	node: string;
	actor: string | null;
	hlc: string;
	payload: string;
}

export interface IncidentPayload {
	run_id?: number | null;
	computer?: string | null;
	rung?: string | null;
	model?: string | null;
	effort?: string | null;
	kind?: string | null;
	task_type?: string | null;
	summary?: string | null;
	reported_by?: string | null;
	reported_at?: string | null;
}
