// @harness-uid u_qi4fisnpc2
// @harness-uid u_blkstate01

/** The fields of a blocked item that decide whether it waits on Daniel or on other work. */
export interface TrackerBlockedState {
	status?: string | null;
	needs_daniel?: boolean | number | null;
	resolved?: boolean | number | null;
	blocked_reason?: string | null;
	answered_at?: string | null;
	asked_at?: string | null;
	parked_until?: string | null;
	notes_log?: readonly { at: string; text: string }[] | null;
}
