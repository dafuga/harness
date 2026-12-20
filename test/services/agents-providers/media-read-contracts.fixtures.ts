import {
	MEDIA_READ_CONTRACT_VERSION,
	X_READ_LIMITS,
	YOUTUBE_READ_LIMITS,
	type MediaReadOperation,
	type MediaReadProvenance,
	type MediaReadProvider,
	type XFeedReadAdapter,
	type YouTubeReadAdapter
} from '../../../src/core/agents-providers/mediaReadContracts.types';
import { MediaReadBrokerService } from '../../../src/services/agents-providers/MediaReadBrokerService';
import type { XMockState } from './media-read-contracts.fixtures.types';

export type { XMockState };

function makeProvenance(
	provider: MediaReadProvider,
	operation: MediaReadOperation,
	clockMs: number,
	ttlMs: number
): MediaReadProvenance {
	return {
		provider,
		operation,
		mode: 'mock',
		source: 'origin',
		fetchedAt: new Date(clockMs).toISOString(),
		freshUntil: new Date(clockMs + ttlMs).toISOString(),
		contractVersion: MEDIA_READ_CONTRACT_VERSION
	};
}

function samplePost(scope: { appId: string; userId: string; accountId: string }, time: string) {
	return {
		id: `${scope.userId}-1`,
		author: scope.accountId,
		name: scope.userId,
		text: `Post for ${scope.appId}/${scope.userId}`,
		link: `https://x.com/${scope.accountId}/status/1`,
		time,
		counts: { likes: 4, reposts: 'not recorded' as const, replies: 1 }
	};
}

function makeXAdapter(
	getClock: () => number,
	getMode: () => XMockState,
	onCall: () => void
): XFeedReadAdapter {
	return {
		async readFeed(scope, request) {
			onCall();
			const provenance = makeProvenance('x', 'x.feed.read', getClock(), X_READ_LIMITS.cacheTtlMs);
			const mode = getMode();
			if (mode === 'signed-out' || mode === 'site-check') {
				return { status: 'error', code: mode, message: `X ${mode}.`, retryable: false, provenance };
			}
			const posts = mode === 'empty' ? [] : [samplePost(scope, provenance.fetchedAt)];
			return {
				status: 'ok',
				data: { source: request.source, posts },
				pagination: {
					hasMore: false,
					limit: request.pagination?.limit ?? X_READ_LIMITS.maxPageSize
				},
				provenance
			};
		}
	};
}

function sampleRecommendation(userId: string) {
	return {
		videoId: `vid-${userId}`,
		title: `Lesson for ${userId}`,
		channel: 'Open Science',
		publishedAt: 'not recorded' as const,
		link: `https://www.youtube.com/watch?v=vid-${userId}`
	};
}

function makeYouTubeAdapter(getClock: () => number, onCall: () => void): YouTubeReadAdapter {
	return {
		async listRecommendations(scope, request) {
			onCall();
			const provenance = makeProvenance(
				'youtube',
				'youtube.recommendations.list',
				getClock(),
				YOUTUBE_READ_LIMITS.cacheTtlMs
			);
			const limit = request.pagination?.limit ?? YOUTUBE_READ_LIMITS.maxPageSize;
			return {
				status: 'ok',
				data: { items: [sampleRecommendation(scope.userId)] },
				pagination: { hasMore: false, limit },
				provenance
			};
		},
		async getCaptions(_scope, request) {
			onCall();
			const provenance = makeProvenance(
				'youtube',
				'youtube.captions.get',
				getClock(),
				YOUTUBE_READ_LIMITS.cacheTtlMs
			);
			if (request.videoId === 'no-caps') {
				return {
					status: 'error',
					code: 'captions-unavailable',
					message: 'No captions.',
					retryable: false,
					provenance
				};
			}
			const lang = request.preferredLanguage ?? 'en';
			return {
				status: 'ok',
				data: {
					videoId: request.videoId,
					language: lang,
					provenance: lang === 'pt' ? 'automatic' : 'manual',
					text: 'Sample caption transcript.'
				},
				provenance
			};
		}
	};
}

export function makeMediaReadHarness() {
	let clockMs = Date.parse('2026-12-20T00:00:00.000Z');
	let xMode: XMockState = 'ok';
	let xCalls = 0;
	let ytCalls = 0;
	const ownedAccounts = new Set([
		'user-alice:x:acct-alice-x',
		'user-bob:x:acct-bob-x',
		'user-alice:youtube:acct-alice-yt',
		'user-bob:youtube:acct-bob-yt'
	]);
	const broker = new MediaReadBrokerService({
		mode: 'mock',
		now: () => clockMs,
		isAccountOwnedByUser: (u, a, p) => ownedAccounts.has(`${u}:${p}:${a}`),
		xAdapter: makeXAdapter(
			() => clockMs,
			() => xMode,
			() => xCalls++
		),
		youtubeAdapter: makeYouTubeAdapter(
			() => clockMs,
			() => ytCalls++
		)
	});
	return {
		broker,
		advance: (ms: number) => {
			clockMs += ms;
		},
		setXMode: (mode: XMockState) => {
			xMode = mode;
		},
		counts: () => ({ xCalls, ytCalls })
	};
}
