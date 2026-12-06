// @harness-uid u_nmh5njeszi
import type { XFeedProvider } from '../../../services/agents-providers/x-feed-service/xFeed.types';

export interface CreateXFeedProviderOptions {
	createLiveProvider?: () => XFeedProvider;
	log?: (message: string) => void;
}
