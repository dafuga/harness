// @harness-uid u_h4vbtytxz5
import type { XPost } from '../../../core/agents-providers/xDigest.types';

export type XFeedSource = 'following' | 'forYou' | 'mentions' | 'bookmarks' | 'list';
export type XFeedSnapshot = { source: XFeedSource; mock: true; posts: XPost[] };
export type XFeedMockCase = 'ok' | 'unavailable' | 'rate-limited' | 'malformed';
