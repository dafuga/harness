// @harness-uid u_2ccsfmnigz
export interface QuotaTokens {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
}

export interface QuotaUsageEvent {
	id: string;
	session: string;
	itemId?: string;
	model: string;
	at: number;
	tokens: QuotaTokens;
}

export interface QuotaUsageTotal {
	tokens: number;
	weight: number;
	unpricedTokens: number;
}

export interface QuotaUsageWindow {
	consumerListTruncated?: true;
	models: (QuotaUsageTotal & { model: string })[];
	consumers: (QuotaUsageTotal & { session: string; itemId?: string })[];
}

export interface QuotaUsageReading {
	at: number;
	sources: ('claude' | 'codex' | 'gemini')[];
	hour: QuotaUsageWindow;
	day: QuotaUsageWindow;
}

export interface FleetQuotaUsageEntry {
	node: string;
	usage: QuotaUsageReading;
}
