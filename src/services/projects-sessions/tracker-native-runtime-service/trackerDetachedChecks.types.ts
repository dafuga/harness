// @harness-uid u_bl6xl2h4a3
/** A run handed off to detached verification: its shared-check client stopped on purpose. */
export interface DetachedCheckHandoff {
	requestId: string;
	pr?: number;
	head?: string;
	owner?: string;
	repo?: string;
	/** The word naming a pending review. Empty when the reason leaves the reviewer unnamed. */
	reviewer?: string;
}

/** A shared-check result note replicated from the host that ran the request. */
export interface NotedSharedCheck {
	shared: 'passed' | 'failed' | 'cancelled';
	commit: string;
}

export type DetachedCheckState = 'waiting' | 'ready' | 'held' | 'failed' | 'superseded' | 'cleared';

export interface DetachedCheckRecord {
	item_id: string;
	owner: string;
	repo: string | null;
	pr: number | null;
	head: string | null;
	request_id: string;
	queue_host: string | null;
	queue_home: string | null;
	github_run: string | null;
	reviewer: string | null;
	state: DetachedCheckState;
	recheck_at: number | null;
	last_wakeup_key: string | null;
	last_alert_key: string | null;
	created_at: number;
	updated_at: number;
}

export interface DetachedCheckInput {
	itemId: string;
	owner: string;
	requestId: string;
	repo?: string | null;
	pr?: number | null;
	head?: string | null;
	queueHost?: string | null;
	queueHome?: string | null;
	githubRun?: string | null;
	reviewer?: string | null;
	reason?: string;
	recheckAt?: number | null;
}
