// @harness-uid u_gdhunzpp3t
export interface LimitSettings {
	/** Used only when no limit is configured. */
	defaultLimit: number;
	maxLimit: number;
	/** Largest amount one use may hold or spend. */
	maxPerUse: number;
}

export type Settlement =
	| { kind: 'unknown-amount' }
	| { kind: 'over-use' }
	| { kind: 'over-hold' }
	| { kind: 'settle'; spent: number; unused: number };
