// @harness-uid u_bl6xl2h4a3
interface ManualLivenessDetail {
	signalAt: number;
	host?: string;
	expiresAt?: number;
	session?: string;
	summary?: string;
	skewed?: boolean;
	structured?: boolean;
}

export type ResolvedManualLiveness =
	| { state: 'none' }
	| ({ state: 'live' } & ManualLivenessDetail)
	| ({ state: 'unknown' } & ManualLivenessDetail)
	| { state: 'stopped'; stoppedAt: number };

export interface WatchdogManualSessionSummary {
	item_id: string;
	host: string;
	state: 'fresh' | 'expired';
	updated_at: string;
	expires_at: string;
	session?: string;
	summary?: string;
}
