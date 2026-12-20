import { afterEach, expect, test, vi } from 'vitest';
import {
	YOUTUBE_READ_LIMITS,
	type MediaReadScope
} from '../../../src/core/agents-providers/mediaReadContracts.types';
import { MediaReadBrokerService } from '../../../src/services/agents-providers/MediaReadBrokerService';
import { YouTubeMockReadAdapter } from '../../../src/services/agents-providers/YouTubeReadAdapterService';
import type { YouTubeMockCase } from '../../../src/services/agents-providers/youtube-read-adapter/mockYouTubeFixtures';

afterEach(() => vi.unstubAllGlobals());

function makeBroker(mockCase: YouTubeMockCase = 'ok') {
	let clockMs = Date.parse('2026-12-20T00:00:00.000Z');
	const owned = new Set(['user-alice:youtube:acct-alice-yt', 'user-bob:youtube:acct-bob-yt']);
	const adapter = new YouTubeMockReadAdapter({
		development: true,
		mock: true,
		env: { NODE_ENV: 'test' },
		mockCase,
		now: () => clockMs
	});
	const broker = new MediaReadBrokerService({
		mode: 'mock',
		now: () => clockMs,
		isAccountOwnedByUser: (u, a, p) => owned.has(`${u}:${p}:${a}`),
		youtubeAdapter: adapter
	});
	return {
		broker,
		adapter,
		advance: (ms: number) => {
			clockMs += ms;
		}
	};
}

/** Sample consumer outside Fluora reading recommendations and captions via the shared contract. */
async function readStudyBrief(
	broker: MediaReadBrokerService,
	scopeBase: Omit<MediaReadScope, 'operation'>
) {
	const recScope: MediaReadScope = { ...scopeBase, operation: 'youtube.recommendations.list' };
	const capScope: MediaReadScope = { ...scopeBase, operation: 'youtube.captions.get' };
	const recs = await broker.listYouTubeRecommendations(recScope, { pagination: { limit: 1 } });
	if (recs.status !== 'ok' || recs.data.items.length === 0) return { count: 0 };
	const first = recs.data.items[0];
	const caps = await broker.getYouTubeCaptions(capScope, {
		videoId: first.videoId,
		preferredLanguage: 'en'
	});
	return {
		count: recs.data.items.length,
		title: first.title,
		captionProvenance: caps.status === 'ok' ? caps.data.provenance : caps.code
	};
}

test('production guard refuses mock mode when NODE_ENV=production or development=false', () => {
	expect(
		() =>
			new YouTubeMockReadAdapter({ development: true, mock: true, env: { NODE_ENV: 'production' } })
	).toThrow('refused');
	expect(
		() => new YouTubeMockReadAdapter({ development: false, mock: true, env: { NODE_ENV: 'test' } })
	).toThrow('refused');
	expect(
		() => new YouTubeMockReadAdapter({ development: true, mock: false, env: { NODE_ENV: 'test' } })
	).toThrow('refused');
});

test('two apps and two accounts paginate recommendations with missing metadata and zero network calls', async () => {
	const network = vi.fn(() => {
		throw new Error('Unexpected network call');
	});
	vi.stubGlobal('fetch', network);
	const { broker, advance } = makeBroker('ok');

	const fluoraAlice: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-yt',
		provider: 'youtube',
		operation: 'youtube.recommendations.list'
	};
	const cliBobBase = {
		appId: 'study-notes-cli',
		userId: 'user-bob',
		accountId: 'acct-bob-yt',
		provider: 'youtube' as const
	};
	broker.grant(fluoraAlice);
	broker.grant({ ...cliBobBase, operation: 'youtube.recommendations.list' });
	broker.grant({ ...cliBobBase, operation: 'youtube.captions.get' });

	const page1 = await broker.listYouTubeRecommendations(fluoraAlice, { pagination: { limit: 2 } });
	expect(page1.status).toBe('ok');
	if (page1.status === 'ok') {
		expect(page1.data.items.map((item) => item.videoId)).toEqual(['yt_alice_01', 'yt_alice_02']);
		expect(page1.data.items[1].publishedAt).toBe('not recorded');
		expect(page1.data.items[0].link).toBe('https://www.youtube.com/watch?v=yt_alice_01');
		expect(page1.pagination).toEqual({ hasMore: true, limit: 2, nextCursor: '2' });
	}

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const page2 = await broker.listYouTubeRecommendations(fluoraAlice, {
		pagination: { limit: 2, cursor: '2' }
	});
	expect(page2.status === 'ok' && page2.data.items.map((item) => item.videoId)).toEqual([
		'yt_alice_03'
	]);

	const brief = await readStudyBrief(broker, cliBobBase);
	expect(brief).toEqual({
		count: 1,
		title: 'Acoustic Guitar Fingerpicking Basics',
		captionProvenance: 'manual'
	});
	expect(network).not.toHaveBeenCalled();
});

test('caption lookup covers manual, automatic, unavailable language, missing captions and unknown video', async () => {
	const { broker, adapter, advance } = makeBroker('ok');
	const capScope: MediaReadScope = {
		appId: 'study-notes-cli',
		userId: 'user-alice',
		accountId: 'acct-alice-yt',
		provider: 'youtube',
		operation: 'youtube.captions.get'
	};
	broker.grant(capScope);

	const getCaptions = vi.spyOn(adapter, 'getCaptions');
	const manual = await broker.getYouTubeCaptions(capScope, {
		videoId: 'yt_alice_01',
		preferredLanguage: 'en'
	});
	expect(getCaptions).toHaveBeenCalledWith(capScope, {
		videoId: 'yt_alice_01',
		preferredLanguage: 'en'
	});
	expect(manual.status === 'ok' && manual.data.provenance).toBe('manual');

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const auto = await broker.getYouTubeCaptions(capScope, {
		videoId: 'yt_alice_01',
		preferredLanguage: 'pt'
	});
	expect(auto.status === 'ok' && auto.data.provenance).toBe('automatic');

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const wrongLang = await broker.getYouTubeCaptions(capScope, {
		videoId: 'yt_alice_01',
		preferredLanguage: 'ja'
	});
	expect(wrongLang.status === 'error' && wrongLang.code).toBe('captions-unavailable');

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const noCaptions = await broker.getYouTubeCaptions(capScope, { videoId: 'yt_alice_03' });
	expect(noCaptions.status === 'error' && noCaptions.code).toBe('captions-unavailable');

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const unknown = await broker.getYouTubeCaptions(capScope, { videoId: 'yt_missing' });
	expect(unknown.status === 'error' && unknown.code).toBe('not-found');
});

test.each([
	['empty', 'ok'],
	['malformed', 'malformed'],
	['consent-required', 'consent-required'],
	['signed-out', 'signed-out'],
	['throttled', 'throttled']
] as const)('mock case %s returns expected explicit result', async (mockCase, expected) => {
	const { broker } = makeBroker(mockCase);
	const scope: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-yt',
		provider: 'youtube',
		operation: 'youtube.recommendations.list'
	};
	broker.grant(scope);
	const res = await broker.listYouTubeRecommendations(scope, {});
	if (expected === 'ok') {
		expect(res.status === 'ok' && res.data.items).toEqual([]);
	} else {
		expect(res.status === 'error' && res.code).toBe(expected);
	}
});
