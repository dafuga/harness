import { expect, test, vi } from 'vitest';
import { HostedHttpAdapter } from '../../src/adapters/networking-security/hosted-http-adapter/HostedHttpAdapter';
import type { NativeSessionAdapter } from '../../src/adapters/networking-security/NativeSessionAdapter';
import { NativeAuthService } from '../../src/lib/development-tooling/desktop-initialization/NativeAuthService';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import {
	parsePreviewReply,
	projectPreviewCall
} from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/projectPreviewCall';
import type {
	AccountNativePlugin,
	AccountNativeStatus
} from '../../src/models/development-tooling/Environment.types';

const origin = 'https://harness.example.invalid';
const base = '/api/projects/nudge';
const cred = { origin, principalId: 'google:owner', token: 'synthetic-owner-token' };
const openBody = JSON.stringify({ expectedRevision: 'rev-1' });
const replyBody = JSON.stringify({
	body: 'Fixed',
	expectedRevision: 'rev-1',
	host: 'Preview.Example.Test'
});
const createBody = JSON.stringify({
	commentId: 'c1',
	partId: 'Card',
	pageId: 'Home',
	versionId: 'prod::v1',
	body: 'Needs spacing',
	expectedRevision: 'rev-1',
	host: 'App.Example.Test'
});

test('preview guards reject .. segments, percent escapes, bad hosts, and query length overflow', () => {
	const badReply = JSON.stringify({
		body: 'ok',
		expectedRevision: 'r',
		host: 'https://evil.example'
	});
	const badCreate = JSON.stringify({ ...JSON.parse(createBody), host: 'bad host/path' });
	const rejected: unknown[] = [
		{ method: 'GET', path: '/api/projects/foo..bar/apps' },
		{ method: 'GET', path: `${base}/comments/%20/reply` },
		{ method: 'GET', path: `${base}/comments?version=v1&host=https://evil.example` },
		{ method: 'GET', path: `${base}/comments?version=${'v'.repeat(65)}` },
		{ method: 'GET', path: `${base}/comments?version=v1&part=${'p'.repeat(121)}` },
		{ method: 'POST', path: `${base}/apps/builds/v1..2/open`, body: openBody },
		{ method: 'POST', path: `${base}/comments/c..1/reply`, body: replyBody },
		{ method: 'POST', path: `${base}/comments/c1/reply`, body: badReply },
		{ method: 'POST', path: `${base}/comments`, body: badCreate },
		{ method: 'GET', path: `${base}/platforms?x=1` },
		{ method: 'GET', path: `${base}/platforms`, body: openBody },
		{ method: 'GET', path: '/api/projects/foo..bar/platforms' },
		{ method: 'POST', path: `${base}/platforms`, body: openBody }
	];
	for (const bad of rejected)
		expect(() => projectPreviewCall(bad as never)).toThrow(
			'This project preview request is not allowed.'
		);
	expect(projectPreviewCall({ method: 'GET', path: `${base}/platforms` })).toEqual({
		method: 'GET',
		path: `${base}/platforms`
	});
	const q = projectPreviewCall({
		method: 'GET',
		path: `${base}/comments?version=v1&host=Preview.Example.Test`
	}).query;
	const c = projectPreviewCall({ method: 'POST', path: `${base}/comments`, body: createBody })
		.body as { host: string };
	const r = projectPreviewCall({
		method: 'POST',
		path: `${base}/comments/c1/reply`,
		body: replyBody
	}).body as { host: string };
	expect([q, c.host, r.host]).toEqual([
		{ version: 'v1', host: 'preview.example.test' },
		'app.example.test',
		'preview.example.test'
	]);
});

test('parsePreviewReply strips arbitrary 5xx JSON payloads to a safe error code', () => {
	expect(
		parsePreviewReply(500, JSON.stringify({ error: 'INTERNAL_FAIL', stack: 'SECRET_STACK' }))
	).toEqual({ status: 500, data: { error: 'INTERNAL_FAIL' } });
	expect(
		parsePreviewReply(503, JSON.stringify({ error: 'bad secret\nvalue', detail: 'SECRET' }))
	).toEqual({ status: 503, data: { error: 'unavailable' } });
	expect(parsePreviewReply(502, 'SECRET_RAW_HTML')).toEqual({
		status: 502,
		data: { error: 'unavailable' }
	});
});

test('Electron checks account freshness before calling onDenied on 401 and omits Origin header', async () => {
	let mode: '401' | '403' | 'stale-401' = '403';
	const onDenied = vi.fn(async () => undefined);
	const store = {
		generation: 1,
		available: () => true,
		read: async () => cred,
		clear: async () => undefined
	};
	const fetch = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
		void _init;
		if (String(url).endsWith('/api/auth/status'))
			return Response.json({ actor: { id: cred.principalId, emailVerified: true } });
		if (mode === '403') return Response.json({ error: 'APP_NOT_SHOWN_IN_HUB' }, { status: 403 });
		if (mode === 'stale-401') {
			store.generation++;
			return Response.json({ error: 'unauthorized' }, { status: 401 });
		}
		return Response.json({ error: 'unauthorized' }, { status: 401 });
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
	expect(
		await service.projectPreviewRequest({
			method: 'POST',
			path: `${base}/comments/c1/reply`,
			body: replyBody
		})
	).toEqual({ status: 403, data: { error: 'APP_NOT_SHOWN_IN_HUB' } });
	expect(onDenied).not.toHaveBeenCalled();
	const postCall = fetch.mock.calls.find(([u]) => String(u).includes('/reply'));
	expect((postCall?.[1]?.headers as Record<string, string>)?.origin).toBeUndefined();
	mode = 'stale-401';
	await expect(
		service.projectPreviewRequest({ method: 'GET', path: `${base}/apps` })
	).rejects.toThrow('The Harness account changed.');
	expect(onDenied).not.toHaveBeenCalled();
	mode = '401';
	expect(await service.projectPreviewRequest({ method: 'GET', path: `${base}/apps` })).toEqual({
		status: 401,
		data: { error: 'unauthorized' }
	});
	expect(onDenied).toHaveBeenCalledTimes(1);
	expect(onDenied).toHaveBeenCalledWith(cred.principalId);
});

test('Capacitor does not broadcast project-level denial on preview 403', async () => {
	const signedIn: AccountNativeStatus = {
		configured: true,
		state: 'signed-in',
		actor: { id: 'hub-user-42', name: 'Jordan Lee', email: 'jordan@example.com' }
	};
	const plugin: AccountNativePlugin = {
		status: async () => signedIn,
		connect: async () => signedIn,
		disconnect: async () => ({ configured: true, state: 'signed-out' }),
		request: async () => ({
			status: 403,
			contentType: 'application/json',
			data: btoa(JSON.stringify({ error: 'APP_NOT_SHOWN_IN_HUB' }))
		})
	};
	const bridge = new CapacitorAccountAdapter({ plugin }).connect();
	const listener = vi.fn();
	bridge.onCacheStatus!(listener);
	expect(await bridge.projectPreviewRequest!({ method: 'GET', path: `${base}/apps` })).toEqual({
		status: 403,
		data: { error: 'APP_NOT_SHOWN_IN_HUB' }
	});
	expect(listener).not.toHaveBeenCalled();
});
