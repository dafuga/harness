import { expect, test, vi } from 'vitest';
import { localMethods, mutationMethods, remoteMethods } from '../../../remote/src/index';
import { HostedHttpAdapter } from '../../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../../src/adapters/networking-security/NativeSessionAdapter';
import { LocalOperationsService } from '../../src/lib/development-tooling/desktop-initialization/LocalOperationsService';
import type { LocalControl } from '../../src/lib/development-tooling/desktop-initialization/LocalOperationsService.types';
import { NativeAuthService } from '../../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import type { DesktopBridge } from '../../src/models/development-tooling/DesktopBridge.types';
import type {
	AccountNativeCall,
	AccountNativePlugin,
	AccountNativeStatus
} from '../../src/models/development-tooling/Environment.types';

const origin = 'https://harness.example.invalid';
const base = '/api/projects/nudge';
const cred = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
const openBody = JSON.stringify({ expectedRevision: 'rev-1', idempotencyKey: 'open-key-1' });
const createBody = JSON.stringify({
	commentId: 'c1',
	partId: 'Card',
	pageId: 'Home',
	versionId: 'prod::v1',
	body: '  Needs spacing  ',
	expectedRevision: 'rev-1',
	host: 'app.example.test'
});
const replyBody = JSON.stringify({ body: '  Fixed  ', expectedRevision: 'rev-1' });
const encode = (v: unknown) =>
	btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(v))));

function electron(
	reply: (url: string, init?: RequestInit) => Response,
	onDenied = vi.fn(async () => undefined)
) {
	const store = { generation: 1, available: () => true, read: async () => cred };
	const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
		String(url).endsWith('/api/auth/status')
			? Response.json({ actor: { id: cred.principalId, emailVerified: true } })
			: reply(String(url), init)
	);
	const http = new HostedHttpAdapter({
		origin,
		credentials: store.read,
		onDenied,
		fetch: fetch as unknown as typeof globalThis.fetch
	});
	const opts = { origin, http, store: store as unknown as NativeSessionAdapter, open: vi.fn() };
	return { service: new NativeAuthService(opts), store, fetch, onDenied };
}

test('projectPreviewRequest is registered as a local mutation method', () => {
	for (const list of [localMethods, remoteMethods, mutationMethods])
		expect(list).toContain('projectPreviewRequest');
});

test('Electron NativeAuthService allowlists scoped preview GET and POST without cookies', async () => {
	const { service, fetch } = electron((url, init) => {
		if (url.endsWith('/apps')) return Response.json({ environmentsInOrder: [] });
		if (url.endsWith('/apps/builds')) return Response.json({ builds: [] });
		if (url.includes('/comments?')) return Response.json({ comments: [] });
		return Response.json({ ok: init?.method === 'POST' }, { status: 202 });
	});
	const cases: [Parameters<typeof service.projectPreviewRequest>[0], number][] = [
		[{ method: 'GET', path: `${base}/apps` }, 200],
		[{ method: 'GET', path: `${base}/apps/builds` }, 200],
		[{ method: 'GET', path: `${base}/comments?refresh=1` }, 200],
		[
			{
				method: 'GET',
				path: `${base}/comments?version=prod%3A%3Av1&host=app.example.test&part=Card&page=Home`
			},
			200
		],
		[{ method: 'POST', path: `${base}/apps/builds/v1.2/open`, body: openBody }, 202],
		[{ method: 'POST', path: `${base}/comments`, body: createBody }, 202],
		[{ method: 'POST', path: `${base}/comments/c1/reply`, body: replyBody }, 202]
	];
	for (const [req, status] of cases)
		expect((await service.projectPreviewRequest(req)).status).toBe(status);
	const calls = fetch.mock.calls.filter(([u]) => String(u).includes('/api/projects/'));
	expect(calls).toHaveLength(7);
	for (const [, init] of calls) {
		const h = init?.headers as Record<string, string>;
		expect(h.authorization).toBe('Bearer synthetic-owner-token');
		expect(h.cookie ?? h.origin).toBeUndefined();
		expect(init?.redirect).toBe('error');
	}
	expect(JSON.parse(String(calls[5][1]?.body)).body).toBe('Needs spacing');
	expect(JSON.parse(String(calls[6][1]?.body)).body).toBe('Fixed');
});

test('Electron refuses disallowed paths, queries, methods, and bodies before fetching', async () => {
	const { service, fetch } = electron(() => Response.json({ ok: true }));
	const before = fetch.mock.calls.length;
	const denied: unknown[] = [
		{ method: 'GET', path: 'https://evil.example/api/projects/nudge/apps' },
		{ method: 'GET', path: `${base}/../elan/apps` },
		{ method: 'GET', path: `${base}/comments/%2e%2e/reply` },
		{ method: 'GET', path: `${base}/apps?url=https://evil.example` },
		{ method: 'GET', path: `${base}/apps/builds?refresh=1` },
		{ method: 'GET', path: `${base}/comments?refresh=1&refresh=1` },
		{ method: 'GET', path: `${base}/comments?refresh=1&version=v1` },
		{ method: 'GET', path: `${base}/comments?version=v1&token=x` },
		{ method: 'GET', path: `${base}/comments?host=app.example.test` },
		{ method: 'GET', path: `${base}/comments?version=v1#frag` },
		{ method: 'GET', path: `${base}/comments?version=v1;x=2` },
		{ method: 'GET', path: `${base}/apps`, body: openBody },
		{ method: 'GET', path: `${base}/apps`, url: 'https://evil.example' },
		{ method: 'DELETE', path: `${base}/apps` },
		{ method: 'POST', path: `${base}/apps/prod/release`, body: openBody },
		{ method: 'POST', path: `${base}/comments/c1/resolve`, body: replyBody },
		{ method: 'POST', path: `${base}/comments?refresh=1`, body: createBody },
		{
			method: 'POST',
			path: `${base}/apps/builds/v1/open`,
			body: '{"expectedRevision":"r","extra":1}'
		},
		{ method: 'POST', path: `${base}/comments`, body: '{"body":"only"}' },
		{ method: 'POST', path: `${base}/comments/c1/reply`, body: '{"body":"hi"}' },
		{ method: 'POST', path: `${base}/comments`, body: '{"__proto__":{}}' }
	];
	for (const bad of denied)
		await expect(service.projectPreviewRequest(bad as never)).rejects.toThrow(
			'This project preview request is not allowed.'
		);
	expect(fetch.mock.calls.length).toBe(before);
});

test('Electron preserves error statuses safely, notifies denial, and drops stale answers', async () => {
	let mode: 'conflict' | 'secret' | 'html' | 'denied' | 'switch' = 'conflict';
	const { service, store, onDenied } = electron(() => {
		if (mode === 'conflict') return Response.json({ error: 'REVISION_CONFLICT' }, { status: 409 });
		if (mode === 'secret') return new Response('SECRET_STACK_TRACE', { status: 500 });
		if (mode === 'html') return new Response('<html>oops</html>', { status: 200 });
		if (mode === 'denied') return Response.json({ error: 'forbidden' }, { status: 403 });
		store.generation++;
		return Response.json({ apps: [] });
	});
	const ask = () => service.projectPreviewRequest({ method: 'GET', path: `${base}/apps` });
	expect(await ask()).toEqual({ status: 409, data: { error: 'REVISION_CONFLICT' } });
	mode = 'secret';
	expect(await ask()).toEqual({ status: 500, data: { error: 'unreadable' } });
	mode = 'html';
	await expect(ask()).rejects.toThrow('The Harness Hub sent an unreadable answer.');
	mode = 'denied';
	expect(await ask()).toEqual({ status: 403, data: { error: 'forbidden' } });
	expect(onDenied).toHaveBeenCalledWith(cred.principalId, 'nudge');
	mode = 'switch';
	await expect(ask()).rejects.toThrow('The Harness account changed.');
});

test('LocalOperationsService gates and forwards projectPreviewRequest', async () => {
	const bridge = {} as Omit<DesktopBridge, 'onRunEvent'>;
	const control = {} as LocalControl;
	const req = { type: 'request' as const, id: '1', method: 'projectPreviewRequest' as const };
	const input = { method: 'GET', path: `${base}/apps` };
	await expect(
		new LocalOperationsService({ bridge, control }).handle({ ...req, input })
	).rejects.toThrow('Project previews are unavailable.');
	const projectPreviewRequest = vi.fn(async () => ({ status: 200, data: { ok: true } }));
	const wired = new LocalOperationsService({ bridge, control, projectPreviewRequest });
	expect(await wired.handle({ ...req, input: { epoch: 2, ...input } })).toEqual({
		status: 200,
		data: { ok: true }
	});
	expect(projectPreviewRequest).toHaveBeenCalledWith(input);
});

test('CapacitorAccountAdapter forwards preview calls, preserves 409, and fails closed on 401', async () => {
	const signedIn: AccountNativeStatus = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' }
	};
	const calls: AccountNativeCall[] = [];
	let status = 200;
	let payload: unknown = { environmentsInOrder: [] };
	const plugin: AccountNativePlugin = {
		status: async () => signedIn,
		connect: async () => signedIn,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async (call) => {
			calls.push(call);
			return { status, contentType: 'application/json', data: encode(payload) };
		}
	};
	const preview = new CapacitorAccountAdapter({ plugin }).connect().projectPreviewRequest!;
	expect(await preview({ method: 'GET', path: `${base}/comments?version=v1&page=Home` })).toEqual({
		status: 200,
		data: { environmentsInOrder: [] }
	});
	status = 409;
	payload = { error: 'REVISION_CONFLICT' };
	expect(
		await preview({ method: 'POST', path: `${base}/comments/c1/reply`, body: replyBody })
	).toEqual({ status: 409, data: { error: 'REVISION_CONFLICT' } });
	await expect(preview({ method: 'GET', path: `${base}/apps?x=1` })).rejects.toMatchObject({
		status: 400,
		code: 'request-refused'
	});
	expect(calls).toEqual([
		{ method: 'GET', path: `${base}/comments`, query: { version: 'v1', page: 'Home' } },
		{
			method: 'POST',
			path: `${base}/comments/c1/reply`,
			body: { body: 'Fixed', expectedRevision: 'rev-1' }
		}
	]);
	status = 401;
	payload = { error: 'session-required' };
	expect(await preview({ method: 'GET', path: `${base}/apps` })).toEqual({
		status: 401,
		data: { error: 'session-required' }
	});
});
