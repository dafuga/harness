// @harness-uid u_dv4lnm54rz
/** Structured, expiring presence record for a manually launched session tied to item and host. */
export interface TrackerManualPresence {
	item_id: string;
	host: string;
	session?: string;
	summary?: string;
	updated_at: string;
	expires_at: string;
}

export type TrackerManualPresenceStatus =
	| { state: 'none' }
	| {
			state: 'fresh' | 'expired';
			presence: TrackerManualPresence;
			updatedAt: number;
			expiresAt: number;
			skewed?: boolean;
	  };

export interface TrackerManualPresenceDraft {
	itemId: string;
	host: string;
	now: number;
	ttlMs?: number;
	session?: string;
	summary?: string;
}
