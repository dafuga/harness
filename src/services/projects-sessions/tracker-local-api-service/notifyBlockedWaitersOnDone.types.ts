// @harness-uid u_g7kdpz7bel
export type BlockedWaiterRow = {
	id: string;
	title: string | null;
	blocked_reason: string;
	blocked_on: string | null;
	blocked_owner: string | null;
	blocked_recheck_at: string | null;
	owner: string | null;
};
