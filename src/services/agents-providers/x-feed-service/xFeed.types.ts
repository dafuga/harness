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
export type XFeedErrorCode =
	| 'unavailable'
	| 'rate-limited'
	| 'malformed'
	| 'signed-out'
	| 'site-check'
	| 'mock-forbidden'
	| 'invalid-argument';

export interface XFeedReadOptions {
	since?: string;
	limit?: number;
}

export interface XFeedRequest extends XFeedReadOptions {
	source: XFeedSource;
}

export interface XFeedSnapshot {
	source: XFeedSource;
	mock: boolean;
	posts: XPost[];
	since?: string;
	limit?: number;
}

export interface XFeedProvider {
	readonly mock: boolean;
	readFeed(source: XFeedReadableSource, now: Date): Promise<unknown>;
}

export interface XFeedServiceOptions {
	provider?: XFeedProvider;
	development?: boolean;
	mock?: boolean;
	mockCase?: XFeedMockCase;
	now?: () => Date;
	log?: (message: string) => void;
}
