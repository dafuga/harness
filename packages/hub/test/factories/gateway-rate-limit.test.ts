import { expect, test, vi } from 'vitest';
import { serveHubApiGateway } from '../../src/lib/factories/hubApiFactoryHandlers';
import { checkHubRateLimit } from '../../src/routes/api/[...path]/hubRateLimit';

test('checkHubRateLimit reports skipped, verified, rate-limited, and unavailable explicitly', async () => {
	const context = {
		actor: 'actor-1',
		authorizedScope: 'api:gateway',
		correlationId: 'corr-rl-1'
	};
	const first = vi
		.fn()
		.mockResolvedValueOnce({ count: 1 })
		.mockResolvedValueOnce({ count: 11 })
		.mockRejectedValueOnce(new Error('offline'));
	const db = { prepare: () => ({ bind: () => ({ first }) }) } as unknown as D1Database;
	const postChallenge = new Request('https://hub.example/api/auth/challenge', { method: 'POST' });

	expect(
		await checkHubRateLimit(
			{ request: new Request('https://hub.example/api/auth/status', { method: 'GET' }) },
			context
		)
	).toEqual({ status: 'skipped', reason: 'non-post' });
	expect(
		await checkHubRateLimit(
			{ request: new Request('https://hub.example/api/other', { method: 'POST' }) },
			context
		)
	).toEqual({ status: 'skipped', reason: 'unlisted-route' });
	expect(await checkHubRateLimit({ request: postChallenge, secret: 'fixture' }, context)).toEqual({
		status: 'unavailable',
		reason: 'missing-store'
	});
	expect(await checkHubRateLimit({ request: postChallenge, db }, context)).toEqual({
		status: 'unavailable',
		reason: 'missing-secret'
	});
	expect(
		await checkHubRateLimit({ request: postChallenge, db, secret: 'fixture' }, context)
	).toMatchObject({
		status: 'verified',
		count: 1,
		limit: 10,
		windowSeconds: 60,
		receipt: { trusted: true, confirmed: true, table: 'hub_rate_limits', ...context }
	});
	expect(
		await checkHubRateLimit({ request: postChallenge, db, secret: 'fixture' }, context)
	).toMatchObject({ status: 'rate-limited', count: 11, limit: 10, retryAfterSeconds: 60 });
	expect(
		await checkHubRateLimit({ request: postChallenge, db, secret: 'fixture' }, context)
	).toEqual({ status: 'unavailable', reason: 'store-error' });
});

test('serveHubApiGateway denies limited POST mutations when DB or secret is missing while preserving unauthenticated public reads', async () => {
	const publicRead = await serveHubApiGateway({
		request: new Request('https://hub.example/api/unknown', { method: 'GET' }),
		platform: { env: {} } as unknown as App.Platform
	});
	expect(publicRead.status).toBe(401);

	const db = {
		prepare: () => ({ bind: () => ({ first: async () => ({ count: 1 }) }) })
	} as unknown as D1Database;
	for (const env of [{ HARNESS_SESSION_SECRET: 'fixture' }, { DB: db }]) {
		const missingStore = await serveHubApiGateway({
			request: new Request('https://hub.example/api/auth/challenge', { method: 'POST' }),
			platform: { env } as unknown as App.Platform
		});
		expect(missingStore.status).toBe(503);
		expect(missingStore.headers.get('cache-control')).toBe('no-store');
		const missingHostLimit = await serveHubApiGateway({
			request: new Request('https://hub.example/api/remote/hosts', { method: 'POST' }),
			platform: { env } as unknown as App.Platform
		});
		expect(missingHostLimit.status).toBe(503);
	}
});
