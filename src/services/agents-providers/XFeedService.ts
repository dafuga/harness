// @harness-uid u_yjorl3yung
import type { AgentToolDefinition } from './AgentToolSafetyService.types';
import { mockXFeed } from './x-feed-service/mockXFeed';
import { parseXPosts } from './x-feed-reader-service/parseXPosts';
import type { XFeedMockCase, XFeedSnapshot, XFeedSource } from './x-feed-service/xFeed.types';

export const xFeedToolName = 'read_my_x_feed';
export const xFeedSources: readonly XFeedSource[] = [
	'following',
	'forYou',
	'mentions',
	'bookmarks',
	'list'
];

/** Development-only X feed reader and its broker definition. */
export class XFeedService {
	private readonly mockCase?: XFeedMockCase;

	constructor(options: { development: boolean; mock: boolean; mockCase?: XFeedMockCase }) {
		this.mockCase = options.mockCase;
		if (!options.development || !options.mock) throw new Error('X feed is unavailable.');
		console.info('MOCK X feed enabled');
	}

	async read(source: XFeedSource, assertCurrent?: () => void): Promise<XFeedSnapshot> {
		assertCurrent?.();
		const reply = mockXFeed(source, this.mockCase);
		const posts = parseXPosts(reply);
		const empty = Array.isArray(reply) && reply.length === 0;
		if (!posts.length && !empty) throw new Error('X returned an unreadable feed.');
		return { source, mock: true, posts };
	}

	agentTool(): AgentToolDefinition {
		return {
			action: 'network-read',
			prepare: (input) => {
				const source = xFeedSource(input);
				if (!source) return undefined;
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
		return undefined;
	const source = (input as { source: XFeedSource }).source;
	return xFeedSources.includes(source) ? source : undefined;
}
