// @harness-uid u_75sc74vto3
import type { XFeedSource } from '../../services/agents-providers/x-feed-service/xFeed.types';

export interface XFeedCommandOptions {
	source: XFeedSource;
	since?: string;
	limit?: number;
	fresh?: boolean;
	json?: boolean;
}
