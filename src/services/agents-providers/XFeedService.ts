// @harness-uid u_yjorl3yung
import { randomInt } from 'node:crypto';
import { XFeedCacheService } from './x-feed-service/XFeedCacheService';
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
const limits = Object.freeze({
	maxPosts: 40,
	maxScrolls: 15,
	minPauseMs: 2000,
	maxPauseMs: 4000,
	pauseMs: () => randomInt(2000, 4001)
} as const);
const allFeedSources: readonly XFeedReadableSource[] = ['following', 'forYou', 'mentions'];

/** Read-only X feed service and its broker tool definition. */
export class XFeedService {
	private readonly cache?: XFeedCacheService;
	private readonly provider: XFeedProvider;
	private readonly now: () => Date;

	constructor(options: XFeedServiceOptions) {
		this.now = options.now ?? (() => new Date());
		if (options.provider) {
			this.provider = options.provider;
			if (!this.provider.mock) this.cache = new XFeedCacheService(options, this.now);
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
		const { groups, ...metadata } = await this.collect(request, now, assertCurrent);
		assertCurrent?.();
		const rawPosts = request.source === 'all' ? uniquePosts(groups) : groups[0];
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
			...metadata,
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

	private async collect(request: XFeedRequest, now: Date, assertCurrent?: () => void) {
		const sources = request.source === 'all' ? allFeedSources : [request.source];
		const load = (source: XFeedReadableSource) => this.readSingle(source, now);
		if (this.cache) {
			if (sources.some((source) => !allFeedSources.includes(source)))
				throw new XFeedError('invalid-argument', 'Unsupported X feed.');
			return this.cache.read(sources, request.fresh === true, load, assertCurrent);
		}
		const groups: XPost[][] = [];
		for (const source of sources) groups.push(await load(source));
		return { groups };
	}

	private async readSingle(source: XFeedReadableSource, now: Date): Promise<XPost[]> {
		const reply = await this.provider.readFeed(source, now, limits);
		const refusal = z
			.object({ status: z.enum(['signed-out', 'site-check', 'rate-limited']) })
			.safeParse(reply);
		if (refusal.success) throw new XFeedError(refusal.data.status, 'X feed blocked.');
		const posts = parseXPosts(reply as UntrustedValue);
		const empty = Array.isArray(reply) && reply.length === 0;
		if (!posts.length && !empty) {
			throw new XFeedError('malformed', 'X returned an unreadable feed.');
		}
		return posts.slice(0, limits.maxPosts);
	}
}

function uniquePosts(groups: XPost[][]): XPost[] {
	const seen = new Set<string>();
	return groups.flat().filter((post) => {
		if (seen.has(post.id)) return false;
		seen.add(post.id);
		return true;
	});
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
	fresh: z.boolean().optional(),
	since: z.string().refine(isValidXFeedSince).optional(),
	limit: z.number().int().min(1).max(200).optional()
});

export function xFeedRequest(input: unknown): XFeedRequest | undefined {
	const parsed = requestSchema.safeParse(input);
	if (!parsed.success) return undefined;
	return {
		source: parsed.data.source ?? 'all',
		...(parsed.data.fresh !== undefined ? { fresh: parsed.data.fresh } : {}),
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
