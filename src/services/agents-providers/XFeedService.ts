// @harness-uid u_yjorl3yung
import { z } from 'zod';
import { MockXFeedAdapter } from '../../adapters/agents-providers/MockXFeedAdapter';
import type { UntrustedValue } from '../../core/agents-providers/projectAssistant.types';
import type { XPost } from '../../core/agents-providers/xDigest.types';
import type { AgentToolDefinition } from './AgentToolSafetyService.types';
import { parseXPosts } from './x-feed-reader-service/parseXPosts';
import { XFeedError } from './x-feed-service/XFeedError';
import { isValidXFeedSince, parseXFeedSince } from './x-feed-service/parseXFeedSince';
import type {
	XFeedProvider,
	XFeedReadableSource,
	XFeedRequest,
	XFeedServiceOptions,
	XFeedSnapshot,
	XFeedSource
} from './x-feed-service/xFeed.types';

export const xFeedToolName = 'read_my_x_feed';
export const xFeedSources: readonly XFeedSource[] = [
	'following',
	'forYou',
	'mentions',
	'bookmarks',
	'list',
	'all'
];
const allFeedSources: readonly XFeedReadableSource[] = ['following', 'forYou', 'mentions'];

/** Read-only X feed service and its broker tool definition. */
export class XFeedService {
	private readonly provider: XFeedProvider;
	private readonly now: () => Date;

	constructor(options: XFeedServiceOptions) {
		this.now = options.now ?? (() => new Date());
		if (options.provider) {
			this.provider = options.provider;
			return;
		}
		if (!options.development || !options.mock) {
			throw new XFeedError('mock-forbidden', 'X feed is unavailable.');
		}
		(options.log ?? console.error)('MOCK X feed enabled');
		this.provider = new MockXFeedAdapter({ mockCase: options.mockCase });
	}

	async read(
		target: XFeedSource | XFeedRequest,
		assertCurrent?: () => void
	): Promise<XFeedSnapshot> {
		assertCurrent?.();
		const request = typeof target === 'string' ? { source: target } : target;
		const now = this.now();
		const cutoffMs = request.since ? parseXFeedSince(request.since, now) : undefined;
		const limit = validateLimit(request.limit);
		const rawPosts = await this.collect(request.source, now);
		const filtered =
			cutoffMs === undefined
				? rawPosts
				: rawPosts.filter(
						(post) => post.time !== 'not recorded' && Date.parse(post.time) >= cutoffMs
					);
		const posts = limit === undefined ? filtered : filtered.slice(0, limit);
		return {
			source: request.source,
			mock: this.provider.mock,
			posts,
			...(request.since ? { since: request.since } : {}),
			...(limit !== undefined ? { limit } : {})
		};
	}

	agentTool(): AgentToolDefinition {
		return {
			action: 'network-read',
			prepare: (input) => {
				const request = xFeedRequest(input);
				if (!request) return undefined;
				const scope = this.provider.mock ? 'mock' : 'live';
				return {
					resource: `x:${scope}:${request.source}`,
					summary: `Read X posts from ${request.source}.`,
					execute: (assertCurrent) => this.read(request, assertCurrent)
				};
			}
		};
	}

	private async collect(source: XFeedSource, now: Date): Promise<XPost[]> {
		if (source !== 'all') return this.readSingle(source, now);
		const combined: XPost[] = [];
		const seen = new Set<string>();
		for (const item of allFeedSources) {
			for (const post of await this.readSingle(item, now)) {
				if (seen.has(post.id)) continue;
				seen.add(post.id);
				combined.push(post);
			}
		}
		return combined;
	}

	private async readSingle(source: XFeedReadableSource, now: Date): Promise<XPost[]> {
		const reply = await this.provider.readFeed(source, now);
		const posts = parseXPosts(reply as UntrustedValue);
		const empty = Array.isArray(reply) && reply.length === 0;
		if (!posts.length && !empty) {
			throw new XFeedError('malformed', 'X returned an unreadable feed.');
		}
		return posts;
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

const requestSchema = z.strictObject({
	source: z.enum(['following', 'forYou', 'mentions', 'bookmarks', 'list', 'all']).optional(),
	since: z.string().refine(isValidXFeedSince).optional(),
	limit: z.number().int().min(1).max(200).optional()
});

export function xFeedRequest(input: unknown): XFeedRequest | undefined {
	const parsed = requestSchema.safeParse(input);
	if (!parsed.success) return undefined;
	return {
		source: parsed.data.source ?? 'all',
		...(parsed.data.since !== undefined ? { since: parsed.data.since } : {}),
		...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {})
	};
}

function validateLimit(limit: number | undefined): number | undefined {
	if (limit === undefined) return undefined;
	if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
		throw new XFeedError('invalid-argument', `Invalid --limit value: ${limit}`);
	}
	return limit;
}
