import { afterEach, expect, test, vi } from 'vitest';
import {
	X_READ_LIMITS,
	YOUTUBE_READ_LIMITS,
	type MediaReadScope
} from '../../../src/core/agents-providers/mediaReadContracts.types';
import { makeMediaReadHarness } from './media-read-contracts.fixtures';

afterEach(() => vi.unstubAllGlobals());

test('mock Fluora caller and unrelated agent share the same contract with strict user/app cache isolation', async () => {
	const network = vi.fn(() => {
		throw new Error('Unexpected network call');
	});
	vi.stubGlobal('fetch', network);
	const { broker, counts } = makeMediaReadHarness();

	const fluoraAliceX: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-x',
		provider: 'x',
		operation: 'x.feed.read',
		callerKind: 'app'
	};
	const agentAliceX: MediaReadScope = {
		...fluoraAliceX,
		appId: 'research-agent',
		callerKind: 'agent'
	};
	const fluoraBobX: MediaReadScope = {
		...fluoraAliceX,
		userId: 'user-bob',
		accountId: 'acct-bob-x'
	};
	broker.grant(fluoraAliceX);
	broker.grant(agentAliceX);
	broker.grant(fluoraBobX);

	const r1 = await broker.readXFeed(fluoraAliceX, {
		source: 'following',
		pagination: { limit: 999 }
	});
	expect(r1.status).toBe('ok');
	if (r1.status === 'ok') {
		expect(r1.data.posts[0].text).toBe('Post for fluora-mock/user-alice');
		expect(r1.pagination?.limit).toBe(X_READ_LIMITS.maxPageSize);
		expect(r1.provenance.source).toBe('origin');
	}

	const r1Cached = await broker.readXFeed(fluoraAliceX, {
		source: 'following',
		pagination: { limit: 999 }
	});
	expect(r1Cached.status === 'ok' && r1Cached.provenance.source).toBe('cache');

	const rAgent = await broker.readXFeed(agentAliceX, { source: 'following' });
	const rBob = await broker.readXFeed(fluoraBobX, { source: 'following' });
	expect(rAgent.status === 'ok' && rAgent.data.posts[0].text).toBe(
		'Post for research-agent/user-alice'
	);
	expect(rBob.status === 'ok' && rBob.data.posts[0].text).toBe('Post for fluora-mock/user-bob');
	expect(counts().xCalls).toBe(3);
	expect(network).not.toHaveBeenCalled();
});

test('refuses missing identity, cross-user account substitution, denied grants, and revoked grants', async () => {
	const { broker } = makeMediaReadHarness();
	const aliceX: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-x',
		provider: 'x',
		operation: 'x.feed.read'
	};

	const missing = await broker.readXFeed({ ...aliceX, accountId: '' }, { source: 'following' });
	expect(missing.status === 'error' && missing.code).toBe('missing-identity');

	const mismatch = await broker.readXFeed(
		{ ...aliceX, accountId: 'acct-bob-x' },
		{ source: 'following' }
	);
	expect(mismatch.status === 'error' && mismatch.code).toBe('account-mismatch');

	const denied = await broker.readXFeed(aliceX, { source: 'following' });
	expect(denied.status === 'error' && denied.code).toBe('denied');

	broker.grant(aliceX);
	expect((await broker.readXFeed(aliceX, { source: 'following' })).status).toBe('ok');
	expect(broker.revoke(aliceX)).toBe(true);

	const revoked = await broker.readXFeed(aliceX, { source: 'following' });
	expect(revoked.status === 'error' && revoked.code).toBe('revoked');
});

test('supports empty results, cooldown throttling, signed-out and site-check failures', async () => {
	const { broker, advance, setXMode } = makeMediaReadHarness();
	const aliceX: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-x',
		provider: 'x',
		operation: 'x.feed.read'
	};
	broker.grant(aliceX);

	setXMode('empty');
	const empty = await broker.readXFeed(aliceX, { source: 'list' });
	expect(empty.status === 'ok' && empty.data.posts).toEqual([]);

	const throttled = await broker.readXFeed(aliceX, { source: 'mentions' });
	expect(throttled.status === 'error' && throttled.code).toBe('throttled');

	advance(X_READ_LIMITS.minCooldownMs);
	setXMode('signed-out');
	const signedOut = await broker.readXFeed(aliceX, { source: 'mentions' });
	expect(signedOut.status === 'error' && signedOut.code).toBe('signed-out');

	advance(X_READ_LIMITS.minCooldownMs);
	setXMode('site-check');
	const siteCheck = await broker.readXFeed(aliceX, { source: 'forYou' });
	expect(siteCheck.status === 'error' && siteCheck.code).toBe('site-check');
});

test('supports YouTube recommendations and captions with separate limits and explicit caption failure', async () => {
	const { broker, advance } = makeMediaReadHarness();
	const recScope: MediaReadScope = {
		appId: 'fluora-mock',
		userId: 'user-alice',
		accountId: 'acct-alice-yt',
		provider: 'youtube',
		operation: 'youtube.recommendations.list'
	};
	const capScope: MediaReadScope = { ...recScope, operation: 'youtube.captions.get' };
	broker.grant(recScope);
	broker.grant(capScope);

	const recs = await broker.listYouTubeRecommendations(recScope, { pagination: { limit: 100 } });
	expect(recs.status).toBe('ok');
	if (recs.status === 'ok') {
		expect(recs.pagination?.limit).toBe(YOUTUBE_READ_LIMITS.maxPageSize);
		expect(recs.data.items[0].videoId).toBe('vid-user-alice');
	}

	const caps = await broker.getYouTubeCaptions(capScope, {
		videoId: 'vid-user-alice',
		preferredLanguage: 'en'
	});
	expect(caps.status === 'ok' && caps.data.provenance).toBe('manual');

	const throttled = await broker.getYouTubeCaptions(capScope, { videoId: 'no-caps' });
	expect(throttled.status === 'error' && throttled.code).toBe('throttled');

	advance(YOUTUBE_READ_LIMITS.minCooldownMs);
	const noCaps = await broker.getYouTubeCaptions(capScope, { videoId: 'no-caps' });
	expect(noCaps.status === 'error' && noCaps.code).toBe('captions-unavailable');
});
