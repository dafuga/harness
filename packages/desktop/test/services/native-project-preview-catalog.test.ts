import { expect, test, vi } from 'vitest';
import { HostedHttpAdapter } from '../../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../../src/adapters/networking-security/NativeSessionAdapter';
import { NativeAuthService } from '../../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import { projectPreviewCall } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/projectPreviewCall';
import type {
	AccountNativeCall,
	AccountNativePlugin,
	AccountNativeStatus
} from '../../src/models/development-tooling/Environment.types';

const origin = 'https://harness.example.invalid';
const cred = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
const catalog = '/api/projects/harness/catalog';
const catalogShot = `${catalog}/home-desktop-1.png`;
const maxShot = `${catalog}/${'a'.repeat(100)}.png`;

const deniedCatalog: unknown[] = [
	{ method: 'GET', path: '/api/projects/nudge/catalog' },
	{ method: 'GET', path: '/api/projects/nudge/catalog/home-1.png' },
	{ method: 'GET', path: `${catalog}?x=1` },
	{ method: 'GET', path: `${catalogShot}?v=1` },
	{ method: 'GET', path: catalog, body: '{}' },
	{ method: 'GET', path: `${catalog}/` },
	{ method: 'GET', path: `${catalog}/.png` },
	{ method: 'GET', path: `${catalog}/${'a'.repeat(101)}.png` },
	{ method: 'GET', path: `${catalog}/Home.png` },
	{ method: 'GET', path: `${catalog}/home_1.png` },
	{ method: 'GET', path: `${catalog}/home.PNG` },
	{ method: 'GET', path: `${catalog}/home.jpg` },
	{ method: 'GET', path: `${catalog}/../apps` },
	{ method: 'GET', path: `${catalog}/a..b.png` },
	{ method: 'GET', path: `${catalog}/sub/a.png` },
	{ method: 'GET', path: `${catalog}/%61.png` },
	{ method: 'POST', path: catalog, body: '{}' },
	{ method: 'POST', path: catalogShot, body: '{}' }
];

test('catalog allowlist admits only exact harness GET JSON paths', () => {
	for (const path of [catalog, catalogShot, maxShot])
		expect(projectPreviewCall({ method: 'GET', path })).toEqual({ method: 'GET', path });
	for (const bad of deniedCatalog)
		expect(() => projectPreviewCall(bad as never)).toThrow(
			'This project preview request is not allowed.'
		);
});

test('Electron forwards exact harness catalog GET paths', async () => {
	const store = { generation: 1, available: () => true, read: async () => cred };
	const fetch = vi.fn(async (url: string | URL | Request) =>
		String(url).endsWith('/api/auth/status')
			? Response.json({ actor: { id: cred.principalId, emailVerified: true } })
			: Response.json({ ok: true, path: String(url) })
	);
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
	expect(await service.projectPreviewRequest({ method: 'GET', path: catalog })).toEqual({
		status: 200,
		data: { ok: true, path: origin + catalog }
	});
	expect(await service.projectPreviewRequest({ method: 'GET', path: catalogShot })).toEqual({
		status: 200,
		data: { ok: true, path: origin + catalogShot }
	});
});

test('Capacitor forwards exact harness catalog GET paths', async () => {

	const calls: AccountNativeCall[] = [];
	const signedIn: AccountNativeStatus = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' }
	};
	const plugin: AccountNativePlugin = {
		status: async () => signedIn,
		connect: async () => signedIn,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async (call) => {
			calls.push(call);
			return {
				status: 200,
				contentType: 'application/json',
				data: btoa(JSON.stringify({ ok: true }))
			};
		}
	};
	const preview = new CapacitorAccountAdapter({ plugin }).connect().projectPreviewRequest!;
	expect(await preview({ method: 'GET', path: catalog })).toEqual({
		status: 200,
		data: { ok: true }
	});
	expect(await preview({ method: 'GET', path: catalogShot })).toEqual({
		status: 200,
		data: { ok: true }
	});
	expect(calls).toEqual([
		{ method: 'GET', path: catalog },
		{ method: 'GET', path: catalogShot }
	]);
});
