// @harness-uid u_h4vbtytxz5
import type { XPost } from '../../../core/agents-providers/xDigest.types';

export type XFeedSource = 'following' | 'forYou' | 'mentions' | 'bookmarks' | 'list' | 'all';
export type XFeedReadableSource = Exclude<XFeedSource, 'all'>;
export type XFeedMockCase =
	| 'ok'
	| 'unavailable'
	| 'rate-limited'
	| 'malformed'
	| 'signed-out'
	| 'site-check';
export type XFeedStop = 'signed-out' | 'site-check' | 'rate-limited';
export type XFeedErrorCode =
	| 'cooldown'
	| 'unavailable'
	| 'rate-limited'
	| 'malformed'
	| 'signed-out'
	| 'site-check'
	| 'mock-forbidden'
	| 'invalid-argument';

export interface XFeedReadOptions {
	fresh?: boolean;
	since?: string;
	limit?: number;
}

export interface XFeedRequest extends XFeedReadOptions {
	source: XFeedSource;
}

export interface XFeedSnapshot {
	source: XFeedSource;
	mock: boolean;
	cached?: boolean;
	fetchedAt?: string;
	posts: XPost[];
	since?: string;
	limit?: number;
}

export interface XFeedLimits {
	readonly maxPosts: 40;
	readonly maxScrolls: 15;
	readonly minPauseMs: 2000;
	readonly maxPauseMs: 4000;
	pauseMs(): number;
}

export interface XFeedProvider {
	readonly mock: boolean;
	readFeed(source: XFeedReadableSource, now: Date, limits: XFeedLimits): Promise<unknown>;
}

export interface XFeedServiceOptions {
	provider?: XFeedProvider;
	stateDir?: string;
	alert?: (code: XFeedStop) => void | Promise<void>;
	development?: boolean;
	mock?: boolean;
	mockCase?: XFeedMockCase;
	now?: () => Date;
	log?: (message: string) => void;
}
