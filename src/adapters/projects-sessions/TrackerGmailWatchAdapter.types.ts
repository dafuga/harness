// @harness-uid u_vo2z2t2su5
export interface TrackerGmailWatchAdapterConfig {
	account: string;
	isActive(watchId: string, threadId: string): boolean;
	readAccessToken(signal: AbortSignal): Promise<string>;
	fetcher?: typeof fetch;
	timeoutMs?: number;
}

export interface GmailHttpFailure extends Error {
	status: number;
	retryAfterMs?: number;
}

export interface GmailMessageRecord {
	id: string;
	threadId: string;
	labelIds?: string[];

	internalDate?: string;
	payload?: { headers?: Array<{ name: string; value: string }> };
}
