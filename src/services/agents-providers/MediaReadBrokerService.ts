import {
	X_READ_LIMITS,
	YOUTUBE_READ_LIMITS,
	type MediaPaginationRequest,
	type MediaReadGrant,
	type MediaReadOperation,
	type MediaReadProvider,
	type MediaReadResult,
	type MediaReadScope,
	type MediaReadSuccess,
	type ProviderReadLimits,
	type XFeedReadAdapter,
	type XFeedReadData,
	type XFeedReadRequest,
	type YouTubeCaptionsData,
	type YouTubeCaptionsRequest,
	type YouTubeReadAdapter,
	type YouTubeRecommendationsData,
	type YouTubeRecommendationsRequest
} from '../../core/agents-providers/mediaReadContracts.types';
import {
	authorizeScope,
	checkScopeCooldown,
	clampRequestLimit,
	scopeKey
} from './media-read-broker-service/authorizeScope';

export { scopeKey } from './media-read-broker-service/authorizeScope';

export interface MediaReadBrokerOptions {
	mode: 'mock' | 'live';
	now?: () => number;
	isAccountOwnedByUser: (userId: string, accountId: string, provider: MediaReadProvider) => boolean;
	xAdapter?: XFeedReadAdapter;
	youtubeAdapter?: YouTubeReadAdapter;
	limits?: Partial<Record<MediaReadProvider, ProviderReadLimits>>;
}

interface CacheEntry<T> {
	expiresAt: number;
	result: MediaReadSuccess<T>;
}

/** Product-neutral scoped broker for X and YouTube read operations. */
export class MediaReadBrokerService {
	private readonly grants = new Map<string, MediaReadGrant>();
	private readonly cache = new Map<string, CacheEntry<unknown>>();
	private readonly inFlight = new Set<string>();
	private readonly lastFetchAt = new Map<string, number>();
	private readonly now: () => number;

	constructor(private readonly options: MediaReadBrokerOptions) {
		this.now = options.now ?? (() => Date.now());
	}

	grant(scope: MediaReadScope, expiresAt?: string): MediaReadGrant {
		const record: MediaReadGrant = {
			scope: { ...scope },
			grantedAt: new Date(this.now()).toISOString(),
			...(expiresAt ? { expiresAt } : {})
		};
		this.grants.set(scopeKey(scope), record);
		return record;
	}

	revoke(scope: MediaReadScope): boolean {
		const key = scopeKey(scope);
		const existing = this.grants.get(key);
		const prefix = `${key}\u001e`;
		for (const cacheKey of this.cache.keys()) {
			if (cacheKey.startsWith(prefix)) this.cache.delete(cacheKey);
		}
		if (!existing) return false;
		existing.revokedAt = new Date(this.now()).toISOString();
		return true;
	}

	readXFeed(
		scope: MediaReadScope,
		request: XFeedReadRequest
	): Promise<MediaReadResult<XFeedReadData>> {
		return this.execute(scope, 'x.feed.read', request, (capped) => {
			if (!this.options.xAdapter) throw new RangeError('X read adapter is not configured.');
			return this.options.xAdapter.readFeed(scope, capped);
		});
	}

	listYouTubeRecommendations(
		scope: MediaReadScope,
		request: YouTubeRecommendationsRequest
	): Promise<MediaReadResult<YouTubeRecommendationsData>> {
		return this.execute(scope, 'youtube.recommendations.list', request, (capped) => {
			if (!this.options.youtubeAdapter) {
				throw new RangeError('YouTube read adapter is not configured.');
			}
			return this.options.youtubeAdapter.listRecommendations(scope, capped);
		});
	}

	getYouTubeCaptions(
		scope: MediaReadScope,
		request: YouTubeCaptionsRequest
	): Promise<MediaReadResult<YouTubeCaptionsData>> {
		return this.execute(scope, 'youtube.captions.get', request, (capped) => {
			if (!this.options.youtubeAdapter) {
				throw new RangeError('YouTube read adapter is not configured.');
			}
			return this.options.youtubeAdapter.getCaptions(scope, capped);
		});
	}

	private limitsFor(provider: MediaReadProvider): ProviderReadLimits {
		return (
			this.options.limits?.[provider] ?? (provider === 'x' ? X_READ_LIMITS : YOUTUBE_READ_LIMITS)
		);
	}

	private async execute<
		Req extends XFeedReadRequest | YouTubeRecommendationsRequest | YouTubeCaptionsRequest,
		Res
	>(
		scope: MediaReadScope,
		expectedOp: MediaReadOperation,
		request: Req,
		run: (capped: Req) => Promise<MediaReadResult<Res>>
	): Promise<MediaReadResult<Res>> {
		const nowMs = this.now();
		const denied = authorizeScope({
			scope,
			expectedOp,
			nowMs,
			mode: this.options.mode,
			grants: this.grants,
			isAccountOwnedByUser: this.options.isAccountOwnedByUser
		});
		if (denied) return denied;
		const limits = this.limitsFor(scope.provider);
		const capped = hasPagination(request)
			? clampRequestLimit(request, limits.maxPageSize)
			: request;
		return executeAuthorized(
			{ inFlight: this.inFlight, lastFetchAt: this.lastFetchAt, cache: this.cache },
			{ scope, mode: this.options.mode, nowMs, limits, capped },
			() => run(capped)
		);
	}
}

function hasPagination(
	request: XFeedReadRequest | YouTubeRecommendationsRequest | YouTubeCaptionsRequest
): request is { pagination: MediaPaginationRequest | undefined } {
	return 'pagination' in request;
}

async function executeAuthorized<Res>(
	state: {
		inFlight: Set<string>;
		lastFetchAt: Map<string, number>;
		cache: Map<string, CacheEntry<unknown>>;
	},
	ctx: {
		scope: MediaReadScope;
		mode: 'mock' | 'live';
		nowMs: number;
		limits: ProviderReadLimits;
		capped: unknown;
	},
	run: () => Promise<MediaReadResult<Res>>
): Promise<MediaReadResult<Res>> {
	const sKey = scopeKey(ctx.scope);
	const cKey = `${sKey}\u001e${JSON.stringify(ctx.capped)}`;
	const cached = state.cache.get(cKey) as CacheEntry<Res> | undefined;
	if (cached && cached.expiresAt > ctx.nowMs) {
		return { ...cached.result, provenance: { ...cached.result.provenance, source: 'cache' } };
	}
	const throttled = checkScopeCooldown({
		scope: ctx.scope,
		mode: ctx.mode,
		nowMs: ctx.nowMs,
		minCooldownMs: ctx.limits.minCooldownMs,
		inFlight: state.inFlight.has(sKey),
		lastFetchMs: state.lastFetchAt.get(sKey)
	});
	if (throttled) return throttled;
	state.inFlight.add(sKey);
	state.lastFetchAt.set(sKey, ctx.nowMs);
	try {
		const reply = await run();
		if (reply.status === 'ok') {
			state.cache.set(cKey, { expiresAt: ctx.nowMs + ctx.limits.cacheTtlMs, result: reply });
		}
		return reply;
	} finally {
		state.inFlight.delete(sKey);
	}
}
