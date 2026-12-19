import {
	MEDIA_READ_CONTRACT_VERSION,
	YOUTUBE_READ_LIMITS,
	type MediaReadFailure,
	type MediaReadFailureCode,
	type MediaReadProvenance,
	type MediaReadResult,
	type MediaReadScope,
	type YouTubeCaptionsData,
	type YouTubeCaptionsRequest,
	type YouTubeReadAdapter,
	type YouTubeRecommendationsData,
	type YouTubeRecommendationsRequest
} from '../../core/agents-providers/mediaReadContracts.types';
import {
	MOCK_YOUTUBE_CAPTIONS_BY_VIDEO,
	MOCK_YOUTUBE_RECOMMENDATIONS_BY_ACCOUNT,
	normalizeYouTubeItem,
	selectMockCaptionTrack,
	type YouTubeMockCase
} from './youtube-read-adapter/mockYouTubeFixtures';

export interface YouTubeMockAdapterOptions {
	development: boolean;
	mock: boolean;
	env?: Readonly<Record<string, string | undefined>>;
	mockCase?: YouTubeMockCase;
	now?: () => number;
}

const FAILURE_SPEC: Record<
	Exclude<YouTubeMockCase, 'ok' | 'empty'>,
	{ code: MediaReadFailureCode; message: string; retryable: boolean; retryAfterMs?: number }
> = {
	malformed: {
		code: 'malformed',
		message: 'YouTube returned an unreadable response.',
		retryable: false
	},
	'consent-required': {
		code: 'consent-required',
		message: 'YouTube requires user consent before reading.',
		retryable: false
	},
	'signed-out': {
		code: 'signed-out',
		message: 'YouTube session is signed out.',
		retryable: false
	},
	throttled: {
		code: 'throttled',
		message: 'YouTube read rate limit reached.',
		retryable: true,
		retryAfterMs: YOUTUBE_READ_LIMITS.minCooldownMs
	}
};

function makeProvenance(scope: MediaReadScope, nowMs: number): MediaReadProvenance {
	return {
		provider: 'youtube',
		operation: scope.operation,
		mode: 'mock',
		source: 'origin',
		fetchedAt: new Date(nowMs).toISOString(),
		freshUntil: new Date(nowMs + YOUTUBE_READ_LIMITS.cacheTtlMs).toISOString(),
		contractVersion: MEDIA_READ_CONTRACT_VERSION
	};
}

function makeFailure(
	scope: MediaReadScope,
	nowMs: number,
	detail: { code: MediaReadFailureCode; message: string; retryable: boolean; retryAfterMs?: number }
): MediaReadFailure {
	return { status: 'error', ...detail, provenance: makeProvenance(scope, nowMs) };
}

function parseCursor(cursor?: string): number {
	if (!cursor) return 0;
	const parsed = Number.parseInt(cursor, 10);
	return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
}

function assertMockAllowed(options: YouTubeMockAdapterOptions): void {
	const env = options.env ?? process.env;
	const isProd = env.NODE_ENV === 'production';
	const switchOn = options.mock || env.HARNESS_YOUTUBE_READ_MOCK === '1';
	if (isProd || !options.development || !switchOn) {
		throw new RangeError('YouTube mock read adapter is refused outside development mock mode.');
	}
}

function sliceRecommendations<T>(
	all: readonly T[],
	pagination?: { limit?: number; cursor?: string }
) {
	const limit = Math.max(
		1,
		Math.min(pagination?.limit ?? YOUTUBE_READ_LIMITS.maxPageSize, YOUTUBE_READ_LIMITS.maxPageSize)
	);
	const offset = parseCursor(pagination?.cursor);
	const items = all.slice(offset, offset + limit);
	const hasMore = offset + limit < all.length;
	return {
		items,
		pagination: { hasMore, limit, ...(hasMore ? { nextCursor: String(offset + limit) } : {}) }
	};
}

/** Deterministic, network-free YouTube recommendations and captions mock adapter. */
export class YouTubeMockReadAdapter implements YouTubeReadAdapter {
	private readonly mockCase: YouTubeMockCase;
	private readonly now: () => number;

	constructor(options: YouTubeMockAdapterOptions) {
		assertMockAllowed(options);
		this.mockCase = options.mockCase ?? 'ok';
		this.now = options.now ?? (() => Date.now());
		console.info('MOCK YouTube read adapter enabled');
	}

	async listRecommendations(
		scope: MediaReadScope,
		request: YouTubeRecommendationsRequest
	): Promise<MediaReadResult<YouTubeRecommendationsData>> {
		const nowMs = this.now();
		if (this.mockCase !== 'ok' && this.mockCase !== 'empty') {
			return makeFailure(scope, nowMs, FAILURE_SPEC[this.mockCase]);
		}
		const rawItems =
			this.mockCase === 'empty'
				? []
				: (MOCK_YOUTUBE_RECOMMENDATIONS_BY_ACCOUNT[scope.accountId] ?? []);
		const normalized = rawItems.map(normalizeYouTubeItem);
		if (normalized.some((item) => !item)) {
			return makeFailure(scope, nowMs, FAILURE_SPEC.malformed);
		}
		const all = normalized.filter((item): item is NonNullable<typeof item> => Boolean(item));
		const page = sliceRecommendations(all, request.pagination);
		return {
			status: 'ok',
			data: { items: page.items },
			pagination: page.pagination,
			provenance: makeProvenance(scope, nowMs)
		};
	}

	async getCaptions(
		scope: MediaReadScope,
		request: YouTubeCaptionsRequest
	): Promise<MediaReadResult<YouTubeCaptionsData>> {
		const nowMs = this.now();
		if (this.mockCase !== 'ok' && this.mockCase !== 'empty') {
			return makeFailure(scope, nowMs, FAILURE_SPEC[this.mockCase]);
		}
		if (!Object.hasOwn(MOCK_YOUTUBE_CAPTIONS_BY_VIDEO, request.videoId)) {
			return makeFailure(scope, nowMs, {
				code: 'not-found',
				message: `Unknown YouTube video: ${request.videoId}.`,
				retryable: false
			});
		}
		const tracks = MOCK_YOUTUBE_CAPTIONS_BY_VIDEO[request.videoId];
		const chosen = selectMockCaptionTrack(tracks, request.preferredLanguage);
		if (!chosen) {
			return makeFailure(scope, nowMs, {
				code: 'captions-unavailable',
				message: 'Requested captions are unavailable for this video.',
				retryable: false
			});
		}
		return {
			status: 'ok',
			data: {
				videoId: request.videoId,
				language: chosen.language,
				provenance: chosen.provenance,
				text: chosen.text
			},
			provenance: makeProvenance(scope, nowMs)
		};
	}
}
