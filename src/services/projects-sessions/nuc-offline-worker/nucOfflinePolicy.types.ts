// @harness-uid u_ncoffwrkra
export interface NucLoadSnapshot {
	readonly status?: string | null;
	readonly cpuPct?: number | null;
	readonly cpuTargetPct?: number | null;
	readonly ramPct?: number | null;
	readonly ramTargetPct?: number | null;
	readonly load1m?: number | null;
	readonly cores?: number | null;
}

export interface NucOfflineItem {
	readonly id: string;
	readonly title: string;
	readonly status: string;
	readonly project?: string | null;
	readonly agent?: string | null;
	readonly computer?: string | null;
	readonly sensitive?: boolean;
	readonly blocked?: boolean;
	readonly awaitingAnswer?: boolean;
	readonly neverAutoLaunch?: boolean;
	readonly held?: boolean;
	readonly deleted?: boolean;
	readonly claimedByLiveRun?: boolean;
	readonly priority?: string | null;
	readonly due?: string | null;
	readonly createdAt?: string | null;
}

export interface NucOfflineStatusSnapshot {
	readonly node: string;
	readonly role: 'hub' | 'spoke';
	readonly dbId: string;
	readonly syncConnected: boolean;
	readonly lastPullAgeMs: number;
	readonly macsOffline: boolean;
	readonly activeRuns?: number;
	readonly nucLoad?: NucLoadSnapshot | null;
	readonly geminiQuotaHeld?: boolean;
	readonly codexQuotaHeld?: boolean;
}

export interface NucOfflineWorkerConfig {
	readonly defaultModel: string;
	readonly fallbackModel: string;
	readonly offlineGraceMs: number;
	readonly maxConcurrent: number;
}

export interface NucOfflineDecision {
	readonly active: boolean;
	readonly reason: string;
	readonly model?: string | null;
	readonly availableSlots?: number;
	readonly eligible: readonly NucOfflineItem[];
	readonly rejected: readonly { id: string; reason: string }[];
}

export interface NucOfflineLaunchPlan {
	readonly itemId: string;
	readonly model: string;
	readonly computer: 'dcnuc3';
	readonly cli: 'agy' | 'codex';
}
