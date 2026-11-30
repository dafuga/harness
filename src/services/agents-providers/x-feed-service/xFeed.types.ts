// @harness-uid u_h4vbtytxz5
import type { XPost } from '../../../core/agents-providers/xDigest.types';

export const xFeedSources = ['following', 'forYou', 'mentions', 'bookmarks', 'list'] as const;
export type XFeedSource = (typeof xFeedSources)[number];
export type XFeedSnapshot = { source: XFeedSource; mock: true; posts: XPost[] };
export const xFeedMockCases = ['ok', 'unavailable', 'rate-limited', 'malformed'] as const;
export type XFeedMockCase = (typeof xFeedMockCases)[number];
