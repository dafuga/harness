import { expect, test } from 'vitest';
import type { SessionRecord } from '../../src/models/accounts-access/HubAuthStore.types';
import {
	hubRouteError,
	hubRouteResponse
} from '../../src/utils/networking-security/hub-route-shell/hubRouteResponse';
import { hubRouteShell } from '../../src/utils/networking-security/hub-route-shell/hubRouteShell';
import { ORIGIN, ada } from '../support/authFixture';

const browserSession: SessionRecord = {
	idHash: 'h'.repeat(64),
	kind: 'browser',
	actor: ada,
	resource: 'projects',
	parentHash: null,
	createdAt: 1,
	expiresAt: 1_000_000,
	revokedAt: null
};
const nativeSession: SessionRecord = { ...browserSession, kind: 'native' };
const strictOrigin = (r: Request) => r.headers.get('origin') !== ORIGIN;

test('hubRouteShell enforces order: method -> rate limit -> origin -> session -> owner -> body -> handler', async () => {
	const trace: string[] = [];
	const req = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', origin: 'https://evil.example' },
		body: JSON.stringify({ name: 'Demo' })
	});

	const wrongMethod = await hubRouteShell(
		new Request(`${ORIGIN}/api/projects`, { method: 'DELETE' }),
		{ method: 'POST', rateLimiter: async () => (trace.push('rateLimit'), null) },
		async () => ({ ok: true })
	);
	expect(wrongMethod.status).toBe(405);
	expect(await wrongMethod.json()).toEqual({ error: 'method-not-allowed' });
	expect(trace).toEqual([]);

	const limited = await hubRouteShell(
		req,
		{
			method: 'POST',
			rateLimiter: async () => (
				trace.push('rateLimit'),
				hubRouteResponse({ error: 'rate-limited' }, { status: 429 })
			),
			sessions: {
				crossOrigin: () => (trace.push('origin'), true),
				resolve: async () => (trace.push('session'), browserSession)
			}
		},
		async () => ({ ok: true })
	);
	expect(limited.status).toBe(429);
	expect(trace).toEqual(['rateLimit']);

	trace.length = 0;
	const crossOrigin = await hubRouteShell(
		req,
		{
			method: 'POST',
			rateLimit: false,
			sessions: {
				crossOrigin: () => (trace.push('origin'), true),
				resolve: async () => (trace.push('session'), browserSession)
			}
		},
		async () => ({ ok: true })
	);
	expect(crossOrigin.status).toBe(403);
	expect(await crossOrigin.json()).toEqual({ error: 'origin-denied' });
	expect(trace).toEqual(['origin']);
});

test('hubRouteShell enforces session, owner, browser-only, native bearer bypass of origin, and JSON body', async () => {
	const req = new Request(`${ORIGIN}/api/projects`, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			Authorization: 'Bearer tok',
			origin: 'https://evil.example'
		},
		body: JSON.stringify({ name: 'Demo' })
	});

	const nativeRes = await hubRouteShell<Record<string, unknown>>(
		req,
		{
			method: 'POST',
			auth: 'owner',
			readBody: 'json',
			rateLimit: false,
			env: { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: ada.id },
			sessions: { crossOrigin: () => true, resolve: async () => nativeSession }
		},
		async ({ actor, body }) => ({ actorId: actor?.id, name: body.name })
	);
	expect(nativeRes.status).toBe(200);
	expect(await nativeRes.json()).toEqual({ actorId: ada.id, name: 'Demo' });
	expect(nativeRes.headers.get('cache-control')).toBe('no-store');
	expect(nativeRes.headers.get('referrer-policy')).toBe('no-referrer');
	expect(nativeRes.headers.get('x-content-type-options')).toBe('nosniff');

	const nonOwner = await hubRouteShell(
		new Request(`${ORIGIN}/api/projects`),
		{
			auth: 'owner',
			rateLimit: false,
			headers: 'private',
			env: { HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: 'other-owner' },
			sessions: { crossOrigin: () => false, resolve: async () => browserSession }
		},
		async () => ({ ok: true })
	);
	expect(nonOwner.status).toBe(403);
	expect(nonOwner.headers.get('cache-control')).toBe('private, no-store');
	expect(await nonOwner.json()).toEqual({ error: 'forbidden' });

	const browserOnly = await hubRouteShell(
		req,
		{
			auth: 'browser',
			rateLimit: false,
			sessions: { crossOrigin: () => false, resolve: async () => nativeSession }
		},
		async () => ({ ok: true })
	);
	expect(browserOnly.status).toBe(401);
	expect(await browserOnly.json()).toEqual({ error: 'session-required' });
});

test('hubRouteShell fails closed on origin check for auth none and missing origin/config', async () => {
	const foreignPost = new Request(`${ORIGIN}/api/auth/challenge`, {
		method: 'POST',
		headers: { origin: 'https://evil.example' }
	});
	const foreignRes = await hubRouteShell(
		foreignPost,
		{
			method: 'POST',
			auth: 'none',
			rateLimit: false,
			sessions: { crossOrigin: strictOrigin, resolve: async () => null }
		},
		async () => ({ ok: true })
	);
	expect(foreignRes.status).toBe(403);
	expect(await foreignRes.json()).toEqual({ error: 'origin-denied' });

	const noConfigRes = await hubRouteShell(
		foreignPost,
		{ method: 'POST', auth: 'none', rateLimit: false, env: {} },
		async () => ({ ok: true })
	);
	expect(noConfigRes.status).toBe(503);
	expect(await noConfigRes.json()).toEqual({ error: 'unavailable' });

	const missingOriginRes = await hubRouteShell(
		new Request(`${ORIGIN}/api/auth/logout`, { method: 'POST' }),
		{
			method: 'POST',
			auth: 'none',
			rateLimit: false,
			sessions: { crossOrigin: strictOrigin, resolve: async () => null }
		},
		async () => ({ ok: true })
	);
	expect(missingOriginRes.status).toBe(403);
	expect(await missingOriginRes.json()).toEqual({ error: 'origin-denied' });
});

test('hubRouteResponse preserves cookies and hubRouteError maps contract and Hub error codes', async () => {
	const withCookie = hubRouteResponse({ ok: true }, { cookies: ['a=1; HttpOnly', 'b=2; Secure'] });
	expect(withCookie.headers.getSetCookie()).toEqual(['a=1; HttpOnly', 'b=2; Secure']);

	const contractCases: [string, number, string][] = [
		['MALFORMED_REQUEST', 400, 'invalid-input'],
		['INVALID_REQUEST', 400, 'invalid-input'],
		['UNAUTHENTICATED', 401, 'session-required'],
		['UNAUTHORIZED', 403, 'forbidden'],
		['NOT_FOUND', 404, 'not-found'],
		['RATE_LIMITED', 429, 'rate-limited'],
		['UNAVAILABLE', 503, 'unavailable'],
		['collaboration-disabled', 503, 'collaboration-disabled']
	];
	for (const [code, status, expected] of contractCases) {
		const res = hubRouteError(Object.assign(new Error('x'), { code }));
		expect(res.status, code).toBe(status);
		expect(await res.json()).toEqual({ error: expected });
		if (status === 429) expect(res.headers.get('retry-after')).toBe('60');
	}

	const privErr = hubRouteError(new Error('secret'), 'private');
	expect(privErr.status).toBe(503);
	expect(privErr.headers.get('cache-control')).toBe('private, no-store');
	expect(await privErr.json()).toEqual({ error: 'unavailable' });
});
