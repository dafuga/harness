// @harness-uid u_dqayvqfnjc
import type {
	MediaReadProvider,
	MediaReadSuccess,
	ProviderReadLimits,
	XFeedReadAdapter,
	YouTubeReadAdapter
} from '../../core/agents-providers/mediaReadContracts.types';

export interface MediaReadBrokerOptions {
	mode: 'mock' | 'live';
	now?: () => number;
	isAccountOwnedByUser: (userId: string, accountId: string, provider: MediaReadProvider) => boolean;
	xAdapter?: XFeedReadAdapter;
	youtubeAdapter?: YouTubeReadAdapter;
	limits?: Partial<Record<MediaReadProvider, ProviderReadLimits>>;
}

export interface CacheEntry<T> {
	expiresAt: number;
	result: MediaReadSuccess<T>;
}
