// @harness-uid u_bl6xl2h4a3
export interface TrackerRecoveryFallback {
	owner: 'Chief of Staff';
	recheckAt: number;
	state: 'active' | 'escalated';
	identity: string;
}

export interface TrackerRecoveryState {
	token: string | null;
	requestedAt: number;
	lastToken?: string | null;
	retryAt: number;
	failures: string[];
	fallback?: TrackerRecoveryFallback;
}
