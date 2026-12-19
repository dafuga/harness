import type { XFeedSource } from '../../services/agents-providers/x-feed-service/xFeed.types';

export const MEDIA_READ_CONTRACT_VERSION = 1 as const;

export type MediaReadProvider = 'x' | 'youtube';
export type MediaReadOperation =
	| 'x.feed.read'
	| 'youtube.recommendations.list'
	| 'youtube.captions.get';
export type MediaReadCallerKind = 'app' | 'agent' | 'cli';

export interface MediaReadScope {
	appId: string;
	userId: string;
	accountId: string;
	provider: MediaReadProvider;
	operation: MediaReadOperation;
	callerKind?: MediaReadCallerKind;
}

export interface MediaReadGrant {
	scope: MediaReadScope;
	grantedAt: string;
	expiresAt?: string;
	revokedAt?: string;
}

export interface ProviderReadLimits {
	maxPageSize: number;
	cacheTtlMs: number;
	minCooldownMs: number;
	maxConcurrentPerScope: number;
}

export const X_READ_LIMITS: Readonly<ProviderReadLimits> = Object.freeze({
	maxPageSize: 50,
	cacheTtlMs: 5 * 60_000,
	minCooldownMs: 60_000,
	maxConcurrentPerScope: 1
});

export const YOUTUBE_READ_LIMITS: Readonly<ProviderReadLimits> = Object.freeze({
	maxPageSize: 30,
	cacheTtlMs: 10 * 60_000,
	minCooldownMs: 30_000,
	maxConcurrentPerScope: 1
});

export interface MediaPaginationRequest {
	cursor?: string;
	limit?: number;
}

export interface MediaPaginationResult {
	nextCursor?: string;
	hasMore: boolean;
	limit: number;
}

export interface MediaReadProvenance {
	provider: MediaReadProvider;
	operation: MediaReadOperation;
	mode: 'mock' | 'live';
	source: 'cache' | 'origin';
	fetchedAt: string;
	freshUntil: string;
	contractVersion: typeof MEDIA_READ_CONTRACT_VERSION;
}

export type MediaReadFailureCode =
	| 'denied'
	| 'revoked'
	| 'account-mismatch'
	| 'missing-identity'
	| 'throttled'
	| 'signed-out'
	| 'site-check'
	| 'consent-required'
	| 'unavailable'
	| 'malformed'
	| 'not-found'
	| 'captions-unavailable';

export interface MediaReadFailure {
	status: 'error';
	code: MediaReadFailureCode;
	message: string;
	retryable: boolean;
	retryAfterMs?: number;
	provenance: MediaReadProvenance;
}

export interface MediaReadSuccess<T> {
	status: 'ok';
	data: T;
	pagination?: MediaPaginationResult;
	provenance: MediaReadProvenance;
}

export type MediaReadResult<T> = MediaReadSuccess<T> | MediaReadFailure;

export type CountOrNotRecorded = number | 'not recorded';

export interface NormalizedXPost {
	id: string;
	author: string;
	name: string;
	text: string;
	link: string;
	time: string | 'not recorded';
	counts: {
		likes: CountOrNotRecorded;
		reposts: CountOrNotRecorded;
		replies: CountOrNotRecorded;
	};
	rawCounts?: string;
}

export interface XFeedReadRequest {
	source: XFeedSource;
	since?: string;
	pagination?: MediaPaginationRequest;
}

export interface XFeedReadData {
	source: XFeedSource;
	posts: NormalizedXPost[];
}

export interface YouTubeRecommendation {
	videoId: string;
	title: string;
	channel: string;
	publishedAt: string | 'not recorded';
	link: string;
}

export interface YouTubeRecommendationsRequest {
	pagination?: MediaPaginationRequest;
}

export interface YouTubeRecommendationsData {
	items: YouTubeRecommendation[];
}

export type YouTubeCaptionProvenance = 'manual' | 'automatic';

export interface YouTubeCaptionsRequest {
	videoId: string;
	preferredLanguage?: string;
}

export interface YouTubeCaptionsData {
	videoId: string;
	language: string;
	provenance: YouTubeCaptionProvenance;
	text: string;
}

export interface XFeedReadAdapter {
	readFeed(
		scope: MediaReadScope,
		request: XFeedReadRequest
	): Promise<MediaReadResult<XFeedReadData>>;
}

export interface YouTubeReadAdapter {
	listRecommendations(
		scope: MediaReadScope,
		request: YouTubeRecommendationsRequest
	): Promise<MediaReadResult<YouTubeRecommendationsData>>;
	getCaptions(
		scope: MediaReadScope,
		request: YouTubeCaptionsRequest
	): Promise<MediaReadResult<YouTubeCaptionsData>>;
}
