import { vi } from 'vitest';
import { HostedHttpAdapter } from '../../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../../src/adapters/networking-security/NativeSessionAdapter';
import { NativeAuthService } from '../../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import type {
	AccountNativeCall,
	AccountNativePlugin,
	AccountNativeStatus
} from '../../src/models/development-tooling/Environment.types';

export const origin = 'https://harness.example.invalid';
export const credential = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
export const base = '/api/projects/nudge/';

export const encodeJson = (payload: unknown) =>
	btoa(
		Array.from(new TextEncoder().encode(JSON.stringify(payload)), (b) =>
			String.fromCharCode(b)
		).join('')
	);

export const buildOpenBody = JSON.stringify({
	expectedRevision: 'rev-1',
	idempotencyKey: 'open-key-123456'
});
export const createCommentBody = JSON.stringify({
	commentId: 'req-comment-1',
	partId: 'Card',
	pageId: 'Home',
	versionId: 'staging::1.2.3',
	body: '  Tighten spacing  ',
	expectedRevision: 'rev-1',
	host: 'Preview.Example.Test',
	idempotencyKey: 'req-comment-1',
	sendToSession: true,
	compareVersion: 'p:abc123'
});
export const replyBody = JSON.stringify({
	body: '  Done  ',
	expectedRevision: 'rev-1',
	host: 'preview.example.test',
	idempotencyKey: 'req-reply-1'
});

export const deniedRequests: unknown[] = [
	{ method: 'DELETE', path: base + 'apps' },
	{ method: 'GET', path: 'https://evil.example/api/projects/nudge/apps' },
	{ method: 'GET', path: '//evil.example/api/projects/nudge/apps' },
	{ method: 'GET', path: '/api/projects/nudge/../auth/status' },
	{ method: 'GET', path: '/api/projects/../auth/status' },
	{ method: 'GET', path: base + 'comments/%2e%2e/reply' },
	{ method: 'GET', path: base + 'apps?url=https://evil.example' },
	{ method: 'GET', path: base + 'apps?' },
	{ method: 'GET', path: base + 'apps/builds?page=1' },
	{ method: 'GET', path: base + 'comments?refresh=1&refresh=1' },
	{ method: 'GET', path: base + 'comments?refresh=1&version=v1' },
	{ method: 'GET', path: base + 'comments?host=preview.example.test' },
	{ method: 'GET', path: base + 'comments?version=v1&token=secret' },
	{ method: 'GET', path: base + 'comments?version=v1&version=v2' },
	{ method: 'GET', path: base + 'comments?version=v1#frag' },
	{ method: 'GET', path: base + 'comments?version=v1&host=https://evil.example' },
	{ method: 'GET', path: base + 'apps', body: '{}' },
	{ method: 'GET', path: base + 'apps', extra: true },
	{ method: 'GET', path: base + 'snapshot' },
	{ method: 'GET', path: '/api/auth/status' },
	{ method: 'POST', path: base + 'apps', body: buildOpenBody },
	{ method: 'POST', path: base + 'comments?refresh=1', body: createCommentBody },
	{ method: 'POST', path: base + 'comments' },
	{ method: 'POST', path: base + 'comments', body: 'not-json' },
	{ method: 'POST', path: base + 'comments', body: '[]' },
	{
		method: 'POST',
		path: base + 'apps/builds/v1/open',
		body: JSON.stringify({ expectedRevision: 'r', extra: 1 })
	},
	{ method: 'POST', path: base + 'apps/builds/../open', body: buildOpenBody },
	{ method: 'POST', path: base + 'comments/../reply', body: replyBody },
	{
		method: 'POST',
		path: base + 'comments/c1/reply',
		body: JSON.stringify({ body: 'ok', expectedRevision: 'r', host: 'https://evil.example' })
	},
	{
		method: 'POST',
		path: base + 'comments',
		body: JSON.stringify({
			commentId: 'c1',
			partId: 'p',
			pageId: 'pg',
			versionId: 'v',
			body: 'hi',
			expectedRevision: 'r',
			sendToSession: 1
		})
	},
	{
		method: 'POST',
		path: base + 'comments/c1/reply',
		body: replyBody,
		origin: 'https://evil.example'
	}
];

export function electronFixture(reply: (url: string, init?: RequestInit) => Response) {
	const onDenied = vi.fn(async () => undefined);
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
		onDenied,
		fetch: fetch as unknown as typeof globalThis.fetch
	});
	const service = new NativeAuthService({
		origin,
		http,
		store: store as unknown as NativeSessionAdapter,
		open: vi.fn()
	});
	return { service, store, fetch, onDenied };
}

export function capacitorPluginFixture() {
	const signedIn: AccountNativeStatus = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' }
	};
	const state = {
		status: 200,
		payload: { projectId: 'nudge', environmentsInOrder: [] } as unknown,
		raw: null as string | null
	};
	const calls: AccountNativeCall[] = [];
	const plugin: AccountNativePlugin = {
		status: async () => signedIn,
		connect: async () => signedIn,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async (call) => {
			calls.push(call);
			const data = state.raw ? btoa(state.raw) : encodeJson(state.payload);
			return { status: state.status, contentType: 'application/json', data };
		}
	};
	return { plugin, state, calls };
}
