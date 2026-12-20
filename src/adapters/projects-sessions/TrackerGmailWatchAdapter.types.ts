// @harness-uid u_vo2z2t2su5
export interface TrackerGmailWatchAdapterConfig {
	account: string;
	label?: string;
	readAccessToken(signal: AbortSignal): Promise<string>;
	fetcher?: typeof fetch;
	timeoutMs?: number;
}

export interface GmailPayloadPart {
	mimeType?: string;
	body?: { data?: string };
	parts?: GmailPayloadPart[];
}

export interface GmailMessagePayload {
	headers?: Array<{ name: string; value: string }>;
	mimeType?: string;
	body?: { data?: string };
	parts?: GmailPayloadPart[];
}

export interface GmailHttpFailure extends Error {
	status: number;
	retryAfterMs?: number;
}

export interface GmailMessageRecord {
	id: string;
	threadId: string;
	labelIds?: string[];
	snippet?: string;
	internalDate?: string;
	payload?: GmailMessagePayload;
}
