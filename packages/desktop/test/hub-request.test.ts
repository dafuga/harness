import { test, expect, vi } from 'vitest';
import { NativeAuthService } from '../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { LocalOperationsService } from '../src/lib/development-tooling/desktop-initialization/LocalOperationsService';
import { HostedHttpAdapter } from '../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../src/adapters/networking-security/NativeSessionAdapter';
import type { WireRequest } from '../../../remote/src/index';

const origin = 'https://harness.example.invalid';
const credential = {
	origin,
	principalId: 'google:fixture',
	token: 'synthetic-private-native-token'
};

interface Fixture {
	service: NativeAuthService;
	calls: { url: string; init?: RequestInit }[];
	releaseTarget: () => void;
	targetStarted: Promise<void>;
}

function setup(options: { signedIn?: boolean; deferTarget?: boolean } = {}): Fixture {
	const calls: Fixture['calls'] = [];
	let releaseTarget = () => {};
	let startedTarget = () => {};
	const targetStarted = new Promise<void>((resolve) => (startedTarget = resolve));
	const current = { credential: options.signedIn === false ? null : credential };
	const store = {
		available: () => true,
		generation: 0,
		read: async () => current.credential,
		save: vi.fn(),
		clear: vi.fn(async () => {
			current.credential = null;
		})
	} as unknown as NativeSessionAdapter;
	const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
		const href = String(url);
		calls.push({ url: href, init });
		if (href.endsWith('/api/auth/status'))
			return Response.json({
				actor: { id: credential.principalId, emailVerified: true }
			});
		if (href.endsWith('/api/hub-home')) {
			startedTarget();
			if (options.deferTarget) await new Promise<void>((resolve) => (releaseTarget = resolve));
			return Response.json({ linkedComputers: 2, quotaRemainingPercent: 80 });
		}
		return Response.json({ ok: true });
	});
	const http = new HostedHttpAdapter({
		origin,
		credentials: async () => current.credential,
		fetch: fetchFn as unknown as typeof fetch
	});
	return {
		service: new NativeAuthService({ origin, http, store, open: vi.fn() }),
		calls,
		releaseTarget: () => releaseTarget(),
		targetStarted
	};
}

test('hubRequest runs one authorized GET in the main process and never returns the credential', async () => {
	const fixture = setup();
	const result = await fixture.service.hubRequest({ method: 'GET', path: '/api/hub-home' });
	expect(result).toEqual({ linkedComputers: 2, quotaRemainingPercent: 80 });
	const target = fixture.calls.find((call) => call.url.endsWith('/api/hub-home'));
	expect(target).toBeDefined();
	expect(target?.url).toBe(origin + '/api/hub-home');
	const headers = target?.init?.headers as Record<string, string>;
	expect(headers.authorization).toBe(`Bearer ${credential.token}`);
	expect(JSON.stringify(result)).not.toContain(credential.token);
});

test('hubRequest sends an empty JSON body for POST and no body for GET', async () => {
	const fixture = setup();
	await fixture.service.hubRequest({ method: 'POST', path: '/api/hub-home/chat' });
	const post = fixture.calls.find((call) => call.url.endsWith('/api/hub-home/chat'));
	expect(post?.init?.method).toBe('POST');
	expect(post?.init?.body).toBe('{}');
	await fixture.service.hubRequest({ method: 'get', path: '/api/hub-home' });
	const get = fixture.calls.filter((call) => call.url.endsWith('/api/hub-home')).at(-1);
	expect(get?.init?.method).toBe('GET');
	expect(get?.init?.body).toBeUndefined();
});

test.each([
	['FETCH', '/api/hub-home'],
	['GET', '/api/hub-home?debug=1'],
	['GET', '/api/hub-home#part'],
	['GET', '/api/../tracker-overview'],
	['GET', 'https://evil.example.invalid/api/hub-home'],
	['GET', '/api/'],
	['GET', '/api/hub home'],
	['GET', '//api/hub-home'],
	['GET', '/tracker-overview'],
	['GET', '']
])('hubRequest rejects %s %s before any Hub contact', async (method, path) => {
	const fixture = setup();
	await expect(fixture.service.hubRequest({ method, path })).rejects.toThrow(
		'Invalid Hub request.'
	);
	expect(fixture.calls).toHaveLength(0);
});

test('hubRequest requires a signed-in Hub session', async () => {
	const fixture = setup({ signedIn: false });
	await expect(
		fixture.service.hubRequest({ method: 'GET', path: '/api/hub-home' })
	).rejects.toThrow();
	expect(fixture.calls.some((call) => call.url.endsWith('/api/hub-home'))).toBe(false);
});

test('hubRequest discards an answer that arrives after the account changed', async () => {
	const fixture = setup({ deferTarget: true });
	const pending = fixture.service.hubRequest({ method: 'GET', path: '/api/hub-home' });
	await fixture.targetStarted;
	const disconnected = fixture.service.disconnect();
	fixture.releaseTarget();
	await expect(pending).rejects.toThrow('The Harness account changed.');
	await disconnected;
});

function operations(hubRequest?: (input: { method: string; path: string }) => Promise<unknown>) {
	return new LocalOperationsService({
		bridge: {} as never,
		control: {} as never,
		hubRequest
	});
}

const request = (input: Record<string, unknown>): WireRequest =>
	({ type: 'request', id: '1', method: 'hubRequest', input }) as WireRequest;

test('operations delegates exactly one validated hubRequest shape to the account service', async () => {
	const hubRequest = vi.fn(async () => ({ ok: true }));
	const result = await operations(hubRequest).handle(
		request({ method: 'GET', path: '/api/hub-home' })
	);
	expect(result).toEqual({ ok: true });
	expect(hubRequest).toHaveBeenCalledExactlyOnceWith({
		method: 'GET',
		path: '/api/hub-home'
	});
});

test.each([
	{ method: 'GET', path: '/api/hub-home', body: {} },
	{ method: 'GET' },
	{ path: '/api/hub-home' },
	{ method: 7, path: '/api/hub-home' },
	{}
])('operations refuses malformed hubRequest input %j', async (input) => {
	const hubRequest = vi.fn(async () => ({ ok: true }));
	await expect(operations(hubRequest).handle(request(input))).rejects.toThrow(
		'Hub request unavailable.'
	);
	expect(hubRequest).not.toHaveBeenCalled();
});

test('operations refuses hubRequest when no Hub account is configured', async () => {
	await expect(
		operations(undefined).handle(request({ method: 'GET', path: '/api/hub-home' }))
	).rejects.toThrow('Hub request unavailable.');
});
