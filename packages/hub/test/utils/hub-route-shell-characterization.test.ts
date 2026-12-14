import { expect, test } from 'vitest';
import { hubBody, hubHttp } from '../../src/utils/networking-security/hub-http/hubHttp';
import { hubHttpFailure } from '../../src/routes/api/[...path]/hub-api-controller/hubHttp';
import { hubRateLimit } from '../../src/routes/api/[...path]/hubRateLimit';
import { HubApiController } from '../../src/routes/api/[...path]/hub-api-controller/HubApiController';
import { overviewSessions } from '../../src/routes/api/tracker-overview/trackerOverviewPolicy';
import { ORIGIN, ada } from '../support/authFixture';
import { hubFixture } from '../support/hubFixture';
import { projectionFixture } from '../support/projectionFixture';

function rateLimitDb(count: number): D1Database {
	return {
		prepare: () => ({
			bind: () => ({
				first: async () => ({ count })
			})
		})
	} as unknown as D1Database;
}

test('hubHttp sets exact security and cache headers on JSON responses', async () => {
	const response = hubHttp({ ok: true }, 201);
	expect(response.status).toBe(201);
	expect(response.headers.get('cache-control')).toBe('no-store');
	expect(response.headers.get('referrer-policy')).toBe('no-referrer');
	expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(await response.json()).toEqual({ ok: true });
});

test('hubBody accepts JSON objects and rejects non-JSON, arrays and oversized bodies', async () => {
	const ok = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
		body: JSON.stringify({ name: 'Demo' })
	});
	expect(await hubBody(ok)).toEqual({ name: 'Demo' });

	const wrongType = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: { 'Content-Type': 'text/plain' },
		body: '{"name":"Demo"}'
	});
	await expect(hubBody(wrongType)).rejects.toMatchObject({ code: 'invalid-input' });

	const arrayBody = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: '["a"]'
	});
	await expect(hubBody(arrayBody)).rejects.toMatchObject({ code: 'invalid-input' });

	const huge = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ text: 'x'.repeat(20_001) })
	});
	await expect(hubBody(huge)).rejects.toMatchObject({ code: 'invalid-input' });
});

test('hubHttpFailure maps coded errors and hides unknown errors as 503 unavailable', async () => {
	const cases: [string, number][] = [
		['invalid-input', 400],
		['invalid-request', 400],
		['session-required', 401],
		['origin-denied', 403],
		['forbidden', 403],
		['not-found', 404],
		['method-not-allowed', 405],
		['collaboration-disabled', 503],
		['remote-disabled', 503],
		['unavailable', 503]
	];
	for (const [code, status] of cases) {
		const res = hubHttpFailure(Object.assign(new Error('detail'), { code }));
		expect(res.status, code).toBe(status);
		expect(await res.json()).toEqual({ error: code });
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(res.headers.get('referrer-policy')).toBe('no-referrer');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	}
	const unknown = hubHttpFailure(new Error('internal secret'));
	expect(unknown.status).toBe(503);
	expect(await unknown.json()).toEqual({ error: 'unavailable' });
});

test('hubRateLimit enforces POST limits with 429 Retry-After and ignores GET or unlisted paths', async () => {
	const req = new Request(`${ORIGIN}/api/auth/google`, { method: 'POST' });
	const allowed = await hubRateLimit({
		request: req,
		db: rateLimitDb(20),
		secret: 's'.repeat(32),
		ip: '203.0.113.1',
		now: 1000
	});
	expect(allowed).toBeNull();

	const limited = await hubRateLimit({
		request: req,
		db: rateLimitDb(21),
		secret: 's'.repeat(32),
		ip: '203.0.113.1',
		now: 1000
	});
	expect(limited?.status).toBe(429);
	expect(limited?.headers.get('retry-after')).toBe('60');
	expect(limited?.headers.get('cache-control')).toBe('no-store');
	expect(limited?.headers.get('referrer-policy')).toBe('no-referrer');
	expect(await limited?.json()).toEqual({ error: 'rate-limited' });

	const getReq = new Request(`${ORIGIN}/api/auth/google`, { method: 'GET' });
	expect(
		await hubRateLimit({ request: getReq, db: rateLimitDb(999), secret: 's'.repeat(32) })
	).toBeNull();
});

test('overviewSessions returns null without auth config or DB', () => {
	expect(overviewSessions({})).toBeNull();
	expect(overviewSessions({ HARNESS_PUBLIC_ORIGIN: ORIGIN })).toBeNull();
});

test('session resolution enforces origin check on browser writes and preserves GET/POST/DELETE on /api/projects', async () => {
	const hub = await hubFixture();
	const browser = hub.browser();
	await hub.signIn(browser);
	expect(await hub.auth.actor(browser.request('/api/projects'))).toEqual(ada);
	expect(
		await hub.auth.actor(
			browser.request('/api/projects', {
				method: 'POST',
				headers: { origin: 'https://evil.example' }
			})
		)
	).toBeNull();
	const missingOrigin = await browser.post('/api/auth/logout', {}, { origin: '' });
	expect(missingOrigin.status).toBe(403);
	expect(await missingOrigin.json()).toEqual({ error: 'origin-denied' });

	const f = projectionFixture();
	const getRes = await f.controller.handle(new Request('https://fixture.example/api/projects'));
	expect(getRes.status).toBe(200);
	const delRes = await f.controller.handle(
		new Request('https://fixture.example/api/projects', { method: 'DELETE' })
	);
	expect(delRes.status).toBe(405);
	expect(await delRes.json()).toEqual({ error: 'method-denied' });
	expect(f.controller).toBeInstanceOf(HubApiController);
});
