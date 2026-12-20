// @harness-uid u_bl6xl2h4a3
/**
 * A run handed off to detached verification: its shared-check client stopped on purpose.
 * `verificationOnly` is set only for an explicit no-merge scope (or a bare PR wait with no
 * merge handoff wording); it is omitted for the canonical then-<owner>-merge handoff.
 */
export interface DetachedCheckHandoff {
	requestId: string;
	pr?: number;
	head?: string;
	owner?: string;
	verificationOnly?: boolean;
}

export type DetachedCheckState = 'waiting' | 'ready' | 'held' | 'failed' | 'superseded' | 'cleared';

export interface DetachedCheckRecord {
	item_id: string;
	owner: string;
	repo: string | null;
	pr: number | null;
	head: string | null;
	verification_only: number;
	request_id: string;
	queue_host: string | null;
	queue_home: string | null;
	github_run: string | null;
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
	/** Deliver the verification result without merge authority. Overrides wording derivation. */
	verificationOnly?: boolean;
	queueHost?: string | null;
	queueHome?: string | null;
	githubRun?: string | null;
	reason?: string;
	recheckAt?: number | null;
}
