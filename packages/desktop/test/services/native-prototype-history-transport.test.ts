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
const comment = () =>
	JSON.stringify({
		action: 'comment',
		project: 'elan',
		revision,
		text: 'Looks good',
		requestId
	});

const encodeJson = (payload: unknown) =>
	btoa(
		Array.from(new TextEncoder().encode(JSON.stringify(payload)), (b) =>
			String.fromCharCode(b)
		).join('')
	);

const deniedHistoryCases = [
	{ method: 'GET', history: true },
	{ method: 'GET', revision },
	{ method: 'GET', project: 'BadSlug', history: true },
	{ method: 'GET', project: 'BadSlug', revision },
	{ method: 'GET', project: 'elan', history: false },
	{ method: 'GET', project: 'elan', history: '1' },
	{ method: 'GET', project: 'elan', history: null },
	{ method: 'GET', project: 'elan', revision: 'A'.repeat(64) },
	{ method: 'GET', project: 'elan', revision: 'a'.repeat(63) },
	{ method: 'GET', project: 'elan', revision: `${revision}\n` },
	{ method: 'GET', project: 'elan', history: true, revision },
	{ method: 'GET', project: 'elan', history: true, extra: '1' },
	{ method: 'GET', project: 'elan', history: true, body: '{}' },
	{ method: 'GET', project: 'elan', body: undefined },
	{ method: 'POST', project: 'elan', body: comment(), history: true },
	{ method: 'POST', project: 'elan', body: comment(), revision },
	{ method: 'POST', project: 'elan', body: comment(), history: undefined },
	{ method: 'POST', project: 'elan', body: comment(), revision: undefined }
];

function electronFixture() {
	const store = { generation: 1, available: () => true, read: async () => credential };
	const fetch = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
		void _init;
		const address = String(url);
		if (address.endsWith('/api/auth/status'))
			return Response.json({ actor: { id: credential.principalId, emailVerified: true } });
		if (address.endsWith('/api/prototypes/imports?project=elan&history=1'))
			return Response.json({
				project: 'elan',
				name: 'Élan',
				latestRevision: revision,
				revisions: []
			});
		if (address.endsWith(`/api/prototypes/imports?project=elan&revision=${revision}`))
			return Response.json({
				project: 'elan',
				name: 'Élan',
				revision,
				latestRevision: revision,
				latest: true,
				html: '<p>ok</p>',
				messages: []
			});
		return Response.json({ error: 'unexpected' }, { status: 404 });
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
	return { service, fetch };
}

test('Electron NativeAuthService allows prototype history and pinned revision GETs', async () => {
	const { service, fetch } = electronFixture();
	expect(await service.prototypeRequest({ method: 'GET', project: 'elan', history: true })).toEqual(
		{ project: 'elan', name: 'Élan', latestRevision: revision, revisions: [] }
	);
	expect(
		await service.prototypeRequest({ method: 'GET', project: 'elan', revision })
	).toMatchObject({ project: 'elan', revision, latest: true });

	const calls = fetch.mock.calls.filter(([u]) => String(u).includes('/api/prototypes/imports'));
	expect(calls.map(([u]) => String(u))).toEqual([
		origin + '/api/prototypes/imports?project=elan&history=1',
		origin + `/api/prototypes/imports?project=elan&revision=${revision}`
	]);
	for (const [, init] of calls) {
		const headers = init?.headers as Record<string, string>;
		expect(headers.authorization).toBe('Bearer synthetic-owner-token');
		expect(headers.cookie).toBeUndefined();
		expect(init?.redirect).toBe('error');
	}
});

test('Electron NativeAuthService rejects strict key and query violations before sending', async () => {
	const { service, fetch } = electronFixture();
	const before = fetch.mock.calls.length;
	for (const bad of deniedHistoryCases)
		await expect(service.prototypeRequest(bad as never)).rejects.toThrow(
			'This prototype request is not allowed.'
		);
	expect(fetch.mock.calls.length).toBe(before);
});

test('LocalOperationsService forwards prototype history and revision fields', async () => {
	const bridge = {} as Omit<DesktopBridge, 'onRunEvent'>;
	const control = {} as LocalControl;
	const prototypeRequest = vi.fn(async () => ({ ok: true }));
	const wired = new LocalOperationsService({ bridge, control, prototypeRequest });
	const req = { type: 'request' as const, id: '1', method: 'prototypeRequest' as const };
	await wired.handle({
		...req,
		input: { epoch: 4, method: 'GET', project: 'elan', history: true }
	});
	await wired.handle({ ...req, input: { epoch: 5, method: 'GET', project: 'elan', revision } });
	expect(prototypeRequest).toHaveBeenNthCalledWith(1, {
		method: 'GET',
		project: 'elan',
		history: true
	});
	expect(prototypeRequest).toHaveBeenNthCalledWith(2, {
		method: 'GET',
		project: 'elan',
		revision
	});
});

test('CapacitorAccountAdapter allows history and revision GETs and blocks invalid keys', async () => {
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
			const payload =
				call.query?.history === '1'
					? { project: 'elan', name: 'Élan', latestRevision: revision, revisions: [] }
					: { project: 'elan', name: 'Élan', revision, html: '<p>ok</p>', messages: [] };
			return { status: 200, contentType: 'application/json', data: encodeJson(payload) };
		}
	};
	const proto = new CapacitorAccountAdapter({ plugin }).connect().prototypeRequest!;
	expect(await proto({ method: 'GET', project: 'elan', history: true })).toEqual({
		project: 'elan',
		name: 'Élan',
		latestRevision: revision,
		revisions: []
	});
	expect(await proto({ method: 'GET', project: 'elan', revision })).toMatchObject({
		project: 'elan',
		revision
	});
	expect(calls).toEqual([
		{ method: 'GET', path: '/api/prototypes/imports', query: { project: 'elan', history: '1' } },
		{ method: 'GET', path: '/api/prototypes/imports', query: { project: 'elan', revision } }
	]);
	for (const bad of deniedHistoryCases)
		await expect(proto(bad as never)).rejects.toMatchObject({
			status: 400,
			code: 'request-refused'
		});
	expect(calls).toHaveLength(2);
});
