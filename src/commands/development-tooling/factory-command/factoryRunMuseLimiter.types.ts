export interface MuseLimiterConfig {
	stateDir: string;
	traceDir: string;
	maxConcurrency: number;
	initialBackoffMs: number;
	maxBackoffMs: number;
	quietRecoveryMs: number;
	outageProbeIntervalMs: number;
	outageFallbackWaitMs: number;
	outageMaxWaitMs: number;
	outageRampStepMs: number;
	outageWaitStart?: number;
	skipFallbackWindow?: boolean;
	onStatus?: (line: string) => void;
	pollMs: number;
	slotMaxAgeMs: number;
}

export interface MuseLimiterSlot {
	id: string;
	pid: number;
	startedAt: number;
	maxAgeMs: number;
}

export interface MuseLimiterState {
	effectiveLimit: number;
	pauseUntil: number;
	nextBackoffMs: number;
	lastRateLimitAt: number;
	lastRecoveryAt: number;
	providerHealth: 'healthy' | 'down';
	downSince: number;
	nextProbeAt: number;
	probeSlotId: string | null;
	recoveredAt: number;
	slots: MuseLimiterSlot[];
}

export interface MuseSlotLease {
	slotId: string;
	waitedMs: number;
	isProbe?: boolean;
	release: () => Promise<void>;
}

export interface MuseTraceStatusEvent {
	tsMs: number;
	status: number;
	reason?: string;
}

export type AcquireStepOutcome =
	| { acquired: true; slotId: string; isProbe: boolean }
	| { acquired: false; expired: true; downSince: number }
	| { acquired: false; expired: false; waitingOutage: boolean; downSince: number; waitMs: number };
