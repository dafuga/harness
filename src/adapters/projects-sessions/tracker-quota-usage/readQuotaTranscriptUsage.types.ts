// @harness-uid u_vwgjff4vv5
import type { QuotaUsageEvent } from '../../../utils/projects-sessions/trackerQuotaUsage.types';
import type { CodexQuotaState } from './codexQuotaEvent';

export interface QuotaTranscriptRoots {
	claude: readonly string[];
	codex: readonly string[];
	gemini: readonly string[];
}

export interface QuotaAttemptOwner {
	itemId: string;
	model: string;
}

export type QuotaProvider = keyof QuotaTranscriptRoots;

export interface QuotaTranscriptFileStamp {
	ino: number;
	size: number;
	mtimeMs: number;
}

export interface QuotaTranscriptCacheEntry {
	stamp: QuotaTranscriptFileStamp;
	offset: number;
	partial: string;
	owner?: QuotaAttemptOwner;
	codex?: CodexQuotaState;
	events: QuotaUsageEvent[];
}

export interface QuotaTranscriptCache {
	files: Map<string, QuotaTranscriptCacheEntry>;
}

export type QuotaScanOptions = AbortSignal | { signal?: AbortSignal; cache?: QuotaTranscriptCache };
