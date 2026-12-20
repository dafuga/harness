export interface UpsertRow {
	itemId: string;
	owner: string;
	repo: string | null;
	pr: number | null;
	head: string | null;
	requestId: string;
	queueHost: string | null;
	queueHome: string | null;
	githubRun: string | null;
	reviewer: string | null;
	recheckAt: number | null;
	now: number;
}

export interface BlockedHandoffRow {
	id: string;
	blocked_reason: string | null;
	blocked_owner: string | null;
	owner: string | null;
	repo: string | null;
	blocked_recheck_at: string | null;
	clocks: string | null;
}
