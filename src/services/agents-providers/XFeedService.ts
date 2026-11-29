// @harness-uid u_yjorl3yung
import type { AgentToolDefinition } from './AgentToolSafetyService.types';
import { mockXFeed } from './x-feed-service/mockXFeed';
import { parseXPosts } from './x-feed-reader-service/parseXPosts';
import { xFeedSources } from './x-feed-service/xFeed.types';
import type { XFeedSnapshot, XFeedSource } from './x-feed-service/xFeed.types';

export const xFeedToolName = 'read_my_x_feed';

/** Development-only X feed reader and its broker definition. */
export class XFeedService {
	constructor(options: { development: boolean; mock: boolean }) {
		if (!options.development || !options.mock) throw new Error('X feed is unavailable.');
		console.info('MOCK X feed enabled');
	}

	async read(source: XFeedSource, assertCurrent?: () => void): Promise<XFeedSnapshot> {
		assertCurrent?.();
		return { source, mock: true, posts: parseXPosts(mockXFeed(source)) };
	}

	agentTool(): AgentToolDefinition {
		return {
			action: 'network-read',
			prepare: (input) => {
				const source = xFeedSource(input);
				if (!source) return;
				return {
					resource: `x:mock:${source}`,
					summary: `Read sample X posts from ${source}.`,
					execute: (assertCurrent) => this.read(source, assertCurrent)
				};
			}
		};
	}
}

export function xFeedSource(input: unknown): XFeedSource | undefined {
	if (
		!input ||
		typeof input !== 'object' ||
		!Object.hasOwn(input, 'source') ||
		Object.keys(input).length !== 1
	)
		return;
	const source = (input as { source: XFeedSource }).source;
	return xFeedSources.includes(source) ? source : undefined;
}
