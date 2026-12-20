import { expect, test, vi } from 'vitest';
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
const revision = 'a'.repeat(64);
const requestId = '11111111-1111-4111-8111-111111111111';
const credential = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
const comment = (extra: Record<string, unknown> = {}) =>
	JSON.stringify({
		action: 'comment',
		project: 'elan',
		revision,
		text: '  Looks good  ',
		requestId,
		...extra
	});

const encodeJson = (payload: unknown) =>
	btoa(
		Array.from(new TextEncoder().encode(JSON.stringify(payload)), (b) =>
			String.fromCharCode(b)
		).join('')
	);

function electronFixture(reply: (url: string, init?: RequestInit) => Response) {
	const store = { generation: 1, available: () => true, read: async () => credential };
	const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
		const address = String(url);
		if (address.endsWith('/api/auth/status'))
			return Response.json({ actor: { id: credential.principalId, emailVerified: true } });
		return reply(address, init);
	});
	const http = new HostedHttpAdapter({
		origin,
		credentials: store.read,
		fetch: fetch as unknown as typeof globalThis.fetch
	});
	const service = new NativeAuthService({
		origin,
		http,
		store: store as unknown as NativeSessionAdapter,
		open: vi.fn()
	});
	return { service, store, fetch };
}

test('Electron NativeAuthService allowlists prototype imports without cookies', async () => {
	const { service, fetch } = electronFixture((url, init) => {
		if (url.endsWith('/api/prototypes/imports')) {
			return init?.method === 'POST'
				? Response.json({ ok: true })
				: Response.json({ projects: [{ project: 'elan', name: 'Élan', revision }] });
		}
		if (url.endsWith('/api/prototypes/imports?project=elan'))
			return Response.json({
				project: 'elan',
				name: 'Élan',
				revision,
				html: '<p>ok</p>',
				messages: []
			});
		return Response.json({ error: 'unexpected' }, { status: 404 });
	});

	expect(await service.prototypeRequest({ method: 'GET' })).toEqual({
		projects: [{ project: 'elan', name: 'Élan', revision }]
	});
	expect(await service.prototypeRequest({ method: 'GET', project: 'elan' })).toMatchObject({
		project: 'elan',
		revision
	});
	expect(
		await service.prototypeRequest({ method: 'POST', project: 'elan', body: comment() })
	).toEqual({ ok: true });

	const calls = fetch.mock.calls.filter(([u]) => String(u).includes('/api/prototypes/imports'));
	expect(calls.map(([u]) => String(u))).toEqual([
		origin + '/api/prototypes/imports',
		origin + '/api/prototypes/imports?project=elan',
		origin + '/api/prototypes/imports'
	]);
	for (const [, init] of calls) {
		const headers = init?.headers as Record<string, string>;
		expect(headers.authorization).toBe('Bearer synthetic-owner-token');
		expect(headers.cookie).toBeUndefined();
		expect(init?.redirect).toBe('error');
	}
	expect(JSON.parse(String(calls[2][1]?.body))).toEqual({
		action: 'comment',
		project: 'elan',
		revision,
		text: 'Looks good',
		requestId
	});
});

test('Electron NativeAuthService refuses disallowed prototype requests before sending', async () => {
	const { service, fetch } = electronFixture(() => Response.json({ ok: true }));
	const before = fetch.mock.calls.length;
	const denied = [
		{
			method: 'POST',
			project: 'elan',
			body: JSON.stringify({ action: 'import', project: 'elan' })
		},
		{ method: 'GET', project: '../auth/status' },
		{ method: 'GET', url: 'https://evil.example' },
		{ method: 'POST', project: 'elan', body: comment({ threadId: 'not-a-uuid' }) }
	];
	for (const bad of denied)
		await expect(service.prototypeRequest(bad as never)).rejects.toThrow(
			'This prototype request is not allowed.'
		);
	expect(fetch.mock.calls.length).toBe(before);
});

test('Electron NativeAuthService returns safe errors and drops answers on account switch', async () => {
	let mode: 'error' | 'html' | 'switch' = 'error';
	const { service, store } = electronFixture(() => {
		if (mode === 'error') return new Response('SECRET_STACK_TRACE', { status: 500 });
		if (mode === 'html') return new Response('<html>not json</html>', { status: 200 });
		store.generation++;
		return Response.json({ projects: [] });
	});
	await expect(service.prototypeRequest({ method: 'GET' })).rejects.not.toThrow(
		'SECRET_STACK_TRACE'
	);
	mode = 'html';
	await expect(service.prototypeRequest({ method: 'GET' })).rejects.toThrow(
		'The Harness Hub sent an unreadable answer.'
	);
	mode = 'switch';
	await expect(service.prototypeRequest({ method: 'GET' })).rejects.toThrow(
		'The Harness account changed.'
	);
});

test('LocalOperationsService gates and forwards prototypeRequest', async () => {
	const bridge = {} as Omit<DesktopBridge, 'onRunEvent'>;
	const control = {} as LocalControl;
	const unavailable = new LocalOperationsService({ bridge, control });
	const req = { type: 'request' as const, id: '1', method: 'prototypeRequest' as const };
	await expect(unavailable.handle({ ...req, input: { method: 'GET' } })).rejects.toThrow(
		'Prototype imports are unavailable.'
	);
	const prototypeRequest = vi.fn(async () => ({ projects: [] }));
	const wired = new LocalOperationsService({ bridge, control, prototypeRequest });
	expect(await wired.handle({ ...req, input: { epoch: 3, method: 'GET' } })).toEqual({
		projects: []
	});
	expect(prototypeRequest).toHaveBeenCalledWith({ method: 'GET' });
});

test('CapacitorAccountAdapter routes allowlisted prototype requests through native plugin', async () => {
	const signedIn: AccountNativeStatus = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' }
	};
	const calls: AccountNativeCall[] = [];
	const plugin: AccountNativePlugin = {
		status: async () => signedIn,
		connect: async () => signedIn,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async (call) => {
			calls.push(call);
			let payload: unknown = { projects: [{ project: 'elan', name: 'Élan', revision }] };
			if (call.method === 'POST') payload = { ok: true };
			else if (call.query?.project)
				payload = { project: 'elan', name: 'Élan', revision, html: '<p>ok</p>', messages: [] };
			return { status: 200, contentType: 'application/json', data: encodeJson(payload) };
		}
	};
	const proto = new CapacitorAccountAdapter({ plugin }).connect().prototypeRequest!;
	expect(await proto({ method: 'GET' })).toEqual({
		projects: [{ project: 'elan', name: 'Élan', revision }]
	});
	expect(await proto({ method: 'GET', project: 'elan' })).toMatchObject({
		project: 'elan',
		revision
	});
	expect(await proto({ method: 'POST', project: 'elan', body: comment() })).toEqual({ ok: true });
	expect(calls).toEqual([
		{ method: 'GET', path: '/api/prototypes/imports' },
		{ method: 'GET', path: '/api/prototypes/imports', query: { project: 'elan' } },
		{
			method: 'POST',
			path: '/api/prototypes/imports',
			body: { action: 'comment', project: 'elan', revision, text: 'Looks good', requestId }
		}
	]);
	const importReq = {
		method: 'POST' as const,
		project: 'elan',
		body: JSON.stringify({ action: 'import', project: 'elan' })
	};
	await expect(proto(importReq)).rejects.toMatchObject({ status: 400, code: 'request-refused' });
	await expect(proto({ method: 'GET', project: 'BadSlug' })).rejects.toMatchObject({
		status: 400,
		code: 'request-refused'
	});
	expect(calls).toHaveLength(3);
});
