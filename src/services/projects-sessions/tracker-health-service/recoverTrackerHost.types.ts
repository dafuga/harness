// @harness-uid u_qxtkc33atb
export interface TrackerRecoveryStatus {
	started_at?: string;
	autolaunch?: {
		enabled?: boolean;
		computers?: {
			computer: string;
			state: string;
			last_tick_at: string | null;
			last_error: string | null;
		}[];
	};
	native?: { host_effects_held?: boolean };
}

export interface TrackerRecoveryFailure {
	kind: 'unanswered' | 'dispatch';
	reason: string;
}

export interface TrackerRecoveryState {
	failures: number;
	restarted_at?: number;
	/** Restarts since the service last answered a status call. */
	unanswered_restarts: number;
	/** Restart records still waiting for an answering service. */
	notes: string[];
}

export interface TrackerRecoveryOutcome {
	ok: boolean;
	reason?: string;
	restarted: boolean;
}

export interface TrackerRecoveryPorts {
	now?: () => number;
	/** Resolves false when the service manager refused or did not finish the restart. */
	restart(): Promise<boolean>;
}
