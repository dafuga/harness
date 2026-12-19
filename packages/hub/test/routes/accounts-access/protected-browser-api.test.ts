import { expect, test, vi } from 'vitest';
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { relay } from '../../../src/routes/(accounts-access)/api/protected-browser/relay';

const actor = {
	id: 'google-123456789012345',
	emailVerified: true as const,
	email: 'owner@example.test',
	name: 'Owner'
};
const session = {
	actor,
	kind: 'native' as const,
	resource: 'projects',
	parentHash: null,
	idHash: 'hash',
	createdAt: 1,
	expiresAt: Date.now() + 60000,
	revokedAt: null
};
const settings = {
	HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID: actor.id,
	BROWSER_ACCESS_ID: 'fixture',
	BROWSER_ACCESS_SECRET: 'mock'
};
function call(path: string, body = {}) {
	return new Request('https://hub.example/api/protected-browser?path=' + encodeURIComponent(path), {
		method: 'POST',
		headers: { authorization: 'Bearer fixture', 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
}
test('only the owner native session reaches a fixed broker path without leaking the bearer', async () => {
	const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: true }));
	const path = '/v1/device/requests';
	for (const denied of [
		null,
		{ ...session, kind: 'browser' as const },
		{ ...session, resource: 'project:1' },
		{ ...session, actor: { ...actor, id: 'other' } }
	]) {
		expect((await relay(call(path), denied, settings, send)).ok).toBe(false);
	}
	for (const bad of [
		'//other.test',
		'/v1/device/../agent',
		'/v1/device/bind?x',
		'/api/cloud-grants/start'
	]) {
		expect((await relay(call(bad), session, settings, send)).ok).toBe(false);
	}
	expect(send).not.toHaveBeenCalled();
	expect((await relay(call(path), session, settings, send)).ok).toBe(true);
	const [url, init] = send.mock.calls[0]!;
	expect(url).toBe('https://pb-mac.novaylo.com' + path);
	expect(init.redirect).toBe('manual');
	expect(new Headers(init.headers).has('authorization')).toBe(false);
	expect(new Headers(init.headers).get('CF-Access-Client-Id')).toBe('fixture');
});
test('bind assertion is short lived and scoped to the phone nonce', async () => {
	const keys = await generateKeyPair('ES256', { extractable: true });
	const nonce = 'A'.repeat(43);
	const response = await relay(
		call('assert', { nonce }),
		session,
		{ ...settings, BROWSER_SIGNING_KEY: await exportPKCS8(keys.privateKey) },
		vi.fn()
	);
	const data = await response.json();
	if (
		!data ||
		typeof data !== 'object' ||
		!('id_token' in data) ||
		typeof data.id_token !== 'string'
	)
		throw new Error('Missing test assertion');
	const { id_token } = data;
	const { payload } = await jwtVerify(id_token, keys.publicKey, {
		issuer: 'harness-phone-v1',
		audience: 'https://pb-mac.novaylo.com',
		subject: '123456789012345'
	});
	expect(payload.nonce).toBe(nonce);
	expect(payload.exp! - payload.iat!).toBe(60);
});

test('cloud TEST needs explicit enablement and gets neither Hub bearer nor Access headers', async () => {
	const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ requests: [] }));
	const path = '/api/cloud-grants/list';
	expect((await relay(call(path), session, settings, send)).status).toBe(503);
	expect(send).not.toHaveBeenCalled();
	expect(
		(await relay(call(path), session, { ...settings, BROWSER_CLOUD_TEST: 'enabled' }, send)).ok
	).toBe(true);
	const [url, init] = send.mock.calls[0]!;
	expect(url).toBe('https://harness-tracker-hub-duet-test.danielfugere28.workers.dev' + path);
	expect([...new Headers(init.headers).keys()]).toEqual(['accept', 'content-type']);
});

import { POST } from '../../../src/routes/(accounts-access)/api/protected-browser/+server';
vi.mock('../../../src/routes/api/tracker-overview/trackerOverviewPolicy', () => ({
	overviewSessions: () => ({
		resolve: async (request: Request) =>
			request.headers.get('authorization') === 'Bearer fixture' ? session : null
	})
}));

test('native endpoint rechecks the session and refuses Access HTML instead of showing a login', async () => {
	const send = vi.fn(
		async () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })
	);
	vi.stubGlobal('fetch', send);
	try {
		const request = call('/v1/device/requests');
		const event = { request, platform: { env: settings } } as unknown as Parameters<typeof POST>[0];
		const denied = call('/v1/device/requests');
		denied.headers.delete('authorization');
		expect((await POST({ ...event, request: denied })).status).toBe(401);
		expect(send).not.toHaveBeenCalled();
		const result = await POST(event);
		expect(result.status).toBe(502);
		expect(result.headers.get('cache-control')).toContain('no-store');
		expect(send).toHaveBeenCalledTimes(1);
	} finally {
		vi.unstubAllGlobals();
	}
});

test('workerd never follows an Access redirect on either protected route', async () => {
	const send = vi.fn(async (_url: string, init: RequestInit) => {
		expect(init.redirect).toBe('manual');
		return Response.redirect('https://access.example.test/', 302);
	});
	for (const path of ['/v1/device/bind', '/api/cloud-grants/list']) {
		const reply = await relay(
			call(path),
			session,
			{ ...settings, BROWSER_CLOUD_TEST: 'enabled' },
			send
		);
		expect(reply.status).toBe(502);
		expect(reply.headers.has('location')).toBe(false);
	}
	expect(send).toHaveBeenCalledTimes(2);
});
