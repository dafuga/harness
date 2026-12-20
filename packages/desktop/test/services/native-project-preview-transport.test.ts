import { expect, test, vi } from 'vitest';
import { LocalOperationsService } from '../../src/lib/development-tooling/desktop-initialization/LocalOperationsService';
import type { LocalControl } from '../../src/lib/development-tooling/desktop-initialization/LocalOperationsService.types';
import { CapacitorAccountAdapter } from '../../src/lib/verification-evidence/select-environment/capacitor-account-adapter/CapacitorAccountAdapter';
import type { DesktopBridge } from '../../src/models/development-tooling/DesktopBridge.types';
import {
	base,
	buildOpenBody,
	capacitorPluginFixture,
	createCommentBody,
	deniedRequests,
	electronFixture,
	origin,
	replyBody
} from './native-project-preview-transport.fixture';

function assertElectronPreviewCalls(
	calls: Array<[url: string | Request | URL, init?: RequestInit]>
) {
	expect(calls.map(([u]) => String(u))).toEqual([
		origin + base + 'apps',
		origin + base + 'apps/builds',
		origin +
			base +
			'comments?host=preview.example.test&page=Home&part=Card&version=staging%3A%3A1.2.3',
		origin + base + 'comments?refresh=1',
		origin + base + 'apps/builds/v2/open',
		origin + base + 'comments',
		origin + base + 'comments/req-1/reply'
	]);
	for (const [, init] of calls) {
		const headers = init?.headers as Record<string, string>;
		expect(headers.authorization).toBe('Bearer synthetic-owner-token');
		expect(headers.cookie).toBeUndefined();
		expect(init?.redirect).toBe('error');
		expect(headers.origin).toBe(init?.method === 'POST' ? origin : undefined);
	}
}

test('Electron routes allowlisted preview GET and POST calls with Origin and Bearer only', async () => {
	const { service, fetch } = electronFixture((url, init) => {
		if (init?.method === 'POST') return Response.json({ ok: true }, { status: 202 });
		return Response.json(url.includes('/apps') ? { projectId: 'nudge' } : { comments: [] });
	});
	const commentPath =
		base + 'comments?version=staging%3A%3A1.2.3&host=Preview.Example.Test&page=Home&part=Card';
	const gets = [
		service.projectPreviewRequest({ method: 'GET', path: base + 'apps' }),
		service.projectPreviewRequest({ method: 'GET', path: base + 'apps/builds' }),
		service.projectPreviewRequest({ method: 'GET', path: commentPath }),
		service.projectPreviewRequest({ method: 'GET', path: base + 'comments?refresh=1' })
	];
	const posts = [
		service.projectPreviewRequest({
			method: 'POST',
			path: base + 'apps/builds/v2/open',
			body: buildOpenBody
		}),
		service.projectPreviewRequest({
			method: 'POST',
			path: base + 'comments',
			body: createCommentBody
		}),
		service.projectPreviewRequest({
			method: 'POST',
			path: base + 'comments/req-1/reply',
			body: replyBody
		})
	];
	expect(await Promise.all(gets)).toEqual([
		{ status: 200, data: { projectId: 'nudge' } },
		{ status: 200, data: { projectId: 'nudge' } },
		{ status: 200, data: { comments: [] } },
		{ status: 200, data: { comments: [] } }
	]);
	expect(await Promise.all(posts)).toEqual(
		Array.from({ length: 3 }, () => ({ status: 202, data: { ok: true } }))
	);
	assertElectronPreviewCalls(
		fetch.mock.calls.filter(([u]) => String(u).includes('/api/projects/'))
	);
});

test('Electron fails closed on disallowed preview paths, queries, and bodies', async () => {
	const { service, fetch } = electronFixture(() => Response.json({ ok: true }));
	const before = fetch.mock.calls.length;
	for (const bad of deniedRequests)
		await expect(service.projectPreviewRequest(bad as never)).rejects.toThrow(
			'This project preview request is not allowed.'
		);
	expect(fetch.mock.calls.length).toBe(before);
});

test('Electron preserves 4xx JSON, invalidates 401, hides 5xx secrets, and drops stale replies', async () => {
	let mode: '403' | '404' | '409' | '401' | '500' | 'html200' | 'switch' = '404';
	const { service, store, onDenied } = electronFixture(() => {
		if (mode === '404') return Response.json({ error: 'PROJECT_NOT_FOUND' }, { status: 404 });
		if (mode === '409')
			return Response.json(
				{ error: 'REVISION_CONFLICT', nearestOpenableVersion: 'v1' },
				{ status: 409 }
			);
		if (mode === '403') return Response.json({ error: 'APP_NOT_SHOWN_IN_HUB' }, { status: 403 });
		if (mode === '401') return Response.json({ error: 'unauthorized' }, { status: 401 });
		if (mode === '500') return new Response('SECRET_STACK_TRACE', { status: 500 });
		if (mode === 'html200') return new Response('<html>not json</html>', { status: 200 });
		store.generation++;
		return Response.json({ ok: true });
	});
	expect(await service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 404,
		data: { error: 'PROJECT_NOT_FOUND' }
	});
	mode = '409';
	expect(
		await service.projectPreviewRequest({
			method: 'POST',
			path: base + 'apps/builds/v9/open',
			body: buildOpenBody
		})
	).toEqual({ status: 409, data: { error: 'REVISION_CONFLICT', nearestOpenableVersion: 'v1' } });
	mode = '403';
	expect(await service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 403,
		data: { error: 'APP_NOT_SHOWN_IN_HUB' }
	});
	expect(onDenied).not.toHaveBeenCalled();
	mode = '401';
	expect(await service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 401,
		data: { error: 'unauthorized' }
	});
	expect(onDenied).toHaveBeenCalledTimes(1);
	mode = '500';
	expect(await service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 500,
		data: { error: 'unavailable' }
	});
	mode = 'html200';
	await expect(
		service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })
	).rejects.toThrow('The Harness Hub sent an unreadable answer.');
	mode = 'switch';
	await expect(
		service.projectPreviewRequest({ method: 'GET', path: base + 'apps' })
	).rejects.toThrow('The Harness account changed.');
	expect(onDenied).toHaveBeenCalledTimes(1);
});

test('LocalOperationsService gates and forwards projectPreviewRequest', async () => {
	const bridge = {} as Omit<DesktopBridge, 'onRunEvent'>;
	const control = {} as LocalControl;
	const req = { type: 'request' as const, id: '1', method: 'projectPreviewRequest' as const };
	const unavailable = new LocalOperationsService({ bridge, control });
	await expect(
		unavailable.handle({ ...req, input: { method: 'GET', path: base + 'apps' } })
	).rejects.toThrow('Project previews are unavailable.');
	const projectPreviewRequest = vi.fn(async () => ({ status: 200, data: { ok: true } }));
	const wired = new LocalOperationsService({ bridge, control, projectPreviewRequest });
	expect(
		await wired.handle({ ...req, input: { epoch: 2, method: 'GET', path: base + 'apps' } })
	).toEqual({ status: 200, data: { ok: true } });
	expect(projectPreviewRequest).toHaveBeenCalledWith({ method: 'GET', path: base + 'apps' });
});

test('CapacitorAccountAdapter forwards allowlisted preview calls, preserves 4xx, and fails closed', async () => {
	const { plugin, state, calls } = capacitorPluginFixture();
	const preview = new CapacitorAccountAdapter({ plugin }).connect().projectPreviewRequest!;
	expect(await preview({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 200,
		data: state.payload
	});
	expect(
		await preview({ method: 'GET', path: base + 'comments?version=staging%3A%3A1&part=Card' })
	).toEqual({ status: 200, data: state.payload });
	state.status = 409;
	state.payload = { error: 'REVISION_CONFLICT' };
	expect(
		await preview({ method: 'POST', path: base + 'comments', body: createCommentBody })
	).toEqual({ status: 409, data: { error: 'REVISION_CONFLICT' } });
	state.status = 500;
	state.raw = 'SECRET_STACK_TRACE';
	expect(await preview({ method: 'GET', path: base + 'apps' })).toEqual({
		status: 500,
		data: { error: 'unavailable' }
	});
	state.raw = null;
	for (const bad of deniedRequests)
		await expect(preview(bad as never)).rejects.toMatchObject({
			status: 400,
			code: 'request-refused'
		});
	expect(calls).toHaveLength(4);
	expect(calls[1]).toEqual({
		method: 'GET',
		path: base + 'comments',
		query: { version: 'staging::1', part: 'Card' }
	});
});
