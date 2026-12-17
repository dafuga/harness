// @harness-uid u_ncoffwrkra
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
}

export interface NucOfflineStatusSnapshot {
	readonly node: string;
	readonly role: 'hub' | 'spoke';
	readonly dbId: string;
	readonly syncConnected: boolean;
	readonly lastPullAgeMs: number;
	readonly macsOffline: boolean;
}

export interface NucOfflineWorkerConfig {
	readonly defaultModel: string;
	readonly offlineGraceMs: number;
	readonly maxConcurrent: number;
}

export interface NucOfflineDecision {
	readonly active: boolean;
	readonly reason: string;
	readonly eligible: readonly NucOfflineItem[];
	readonly rejected: readonly { id: string; reason: string }[];
}

export interface NucOfflineLaunchPlan {
	readonly itemId: string;
	readonly model: string;
	readonly computer: 'dcnuc3';
	readonly cli: 'agy';
}
