// @harness-uid u_kw7hf3onif
export interface GeminiQuotaCheckResult {
	allowed: boolean;
	reason: string;
	weeklyPercent?: number;
	fiveHourPercent?: number;
	timestamp?: string;
}

export interface FactoryRunFallbackRecord {
	triggered: boolean;
	fromModel: string;
	toModel: string;
	reason: string;
	priorAttempts: number;
	status: 'passed' | 'failed' | 'blocked';
	blockedReason?: string;
}

export interface FactoryRunTargetCounts {
	attempts: number;
	passed: number;
	failed: number;
	fallbacks: number;
}

export interface FactoryRunFallbackSummary {
	triggered: number;
	passed: number;
	failed: number;
	blocked: number;
	byTarget: Record<string, FactoryRunTargetCounts>;
}
