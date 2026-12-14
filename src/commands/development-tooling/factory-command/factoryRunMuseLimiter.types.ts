export type BuildSlotPool = 'ember' | 'hydrogen';

export interface MuseLimiterConfig {
	stateDir: string;
	traceDir: string;
	initialConcurrency: number;
	maxConcurrency: number;
	totalMaxConcurrency: number;
	initialBackoffMs: number;
	maxBackoffMs: number;
	quietRecoveryMs: number;
	rampStepMs: number;
	cooldownAfterErrorMs: number;
	errorWaveWindowMs: number;
	memoryPressureCriticalLevel: number;
	memoryPressureWarnLevel: number;
	memoryPressureWarnSpacingMs: number;
	outageProbeIntervalMs: number;
	outageFallbackWaitMs: number;
	outageMaxWaitMs: number;
	outageRampStepMs: number;
	outageWaitStart?: number;
	skipFallbackWindow?: boolean;
	onStatus?: (line: string) => void;
	now?: () => number;
	readMemoryPressure?: () => number;
	pollMs: number;
	slotMaxAgeMs: number;
}

export interface MuseLimiterSlot {
	id: string;
	pid: number;
	startedAt: number;
	maxAgeMs: number;
	pool?: BuildSlotPool;
}

export interface MuseLimiterState {
	effectiveLimit: number;
	pauseUntil: number;
	nextBackoffMs: number;
	lastRateLimitAt: number;
	lastErrorWaveAt: number;
	lastRecoveryAt: number;
	lastStartAt: number;
	providerHealth: 'healthy' | 'down';
	downSince: number;
	nextProbeAt: number;
	probeSlotId: string | null;
	recoveredAt: number;
	slots: MuseLimiterSlot[];
}

export interface MuseSlotLease {
	slotId: string;
	pool?: BuildSlotPool;
	overflowReason?: string;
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
	| { acquired: true; slotId: string; pool: BuildSlotPool; isProbe: boolean; overflowReason?: string }
	| { acquired: false; expired: true; downSince: number }
	| { acquired: false; expired: false; waitingOutage: boolean; downSince: number; waitMs: number };
