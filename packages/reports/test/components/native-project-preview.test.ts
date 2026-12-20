import { appCommentVersionId } from '../../src/lib/projects-sessions/hub-home/appViewerComments';
import { expect, test, vi } from 'vitest';
import {
	comparisonAccess,
	previewFetcher
} from '../../src/lib/projects-sessions/hub-home/nativeProjectPreview';
import { loadComparison } from '../../src/components/projects-sessions/hub-home/comparePreview';

const base = '/api/projects/nudge/';
test('native Compare asks the granted bridges for all four sources, including refresh', async () => {
	const prototypeRequest = vi.fn(async () => ({}));
	const projectPreviewRequest = vi.fn(async () => ({ status: 404, data: {} }));
	const fetcher = previewFetcher({ prototypeRequest, projectPreviewRequest }, 'nudge');
	await loadComparison('nudge', 'nudge', prototypeRequest, { fetcher, refresh: true });
	expect(projectPreviewRequest.mock.calls).toEqual(
		['apps', 'apps/builds', 'comments?refresh=1'].map((path) => [
			{ method: 'GET', path: base + path }
		])
	);
	expect(prototypeRequest).toHaveBeenCalledWith({ method: 'GET', project: 'nudge', history: true });
});

test('native preview never falls back to browser fetch or accepts out-of-scope requests', async () => {
	expect(previewFetcher(undefined, 'nudge')).toBeUndefined();
	await expect(previewFetcher({}, 'nudge')!(base + 'apps')).rejects.toThrow();
	const projectPreviewRequest = vi.fn(async () => ({ status: 409, data: { error: 'conflict' } }));
	const send = previewFetcher({ projectPreviewRequest }, 'nudge')!;
	for (const path of [
		'https://example.org/',
		'/api/projects/elan/apps',
		base + '../apps',
		base + 'comments?refresh=1&refresh=1',
		base + 'apps?url=x',
		base + 'comments?token=x',
		base + 'comments/%2e%2e/reply'
	]) {
		await expect(send(path)).rejects.toThrow();
	}
	await expect(send(base + 'apps', { method: 'DELETE' })).rejects.toThrow();
	await expect(send(base + 'comments', { signal: AbortSignal.abort() })).rejects.toThrow();
	expect(projectPreviewRequest).not.toHaveBeenCalled();
	for (const path of ['comments', 'comments/id/reply', 'apps/builds/v2/open']) {
		const init = { method: 'POST', body: '{}' };
		const response = await send(base + path, init);
		expect(projectPreviewRequest).toHaveBeenLastCalledWith({ ...init, path: base + path });
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({ error: 'conflict' });
	}
});
test('comment reads stay version-scoped and cancellation discards a late bridge response', async () => {
	const controller = new AbortController();
	const projectPreviewRequest = vi.fn(async () => {
		controller.abort();
		return { status: 200, data: { comments: [] } };
	});
	const send = previewFetcher({ projectPreviewRequest }, 'nudge')!;
	const path = base + 'comments?version=v1&host=preview.example.test&page=Home&part=Card';
	await expect(send(path, { signal: controller.signal })).rejects.toThrow();
	expect(projectPreviewRequest).toHaveBeenCalledWith({ method: 'GET', path });
});
test('AppPage Compare inherits the revision bridge even without a PrototypePage prop', async () => {
	const prototypeRequest = vi.fn(async () => ({ revision: 'r1' }));
	const projectPreviewRequest = vi.fn(async () => ({ status: 200, data: {} }));
	const { nativeRequest, fetcher } = comparisonAccess(
		{ prototypeRequest, projectPreviewRequest },
		'nudge'
	);
	await nativeRequest!({ method: 'GET', project: 'nudge', revision: 'r1' });
	expect(prototypeRequest).toHaveBeenCalledWith({
		method: 'GET',
		project: 'nudge',
		revision: 'r1'
	});
	await fetcher!(base + 'apps');
	expect(projectPreviewRequest).toHaveBeenCalledWith({ method: 'GET', path: base + 'apps' });
	expect(comparisonAccess({ prototypeRequest }, 'nudge').fetcher).toBeUndefined();
	expect(comparisonAccess(undefined, 'nudge').nativeRequest).toBeUndefined();
});

test('stamped builds fit the comment scope without losing commit, timestamp or environment', () => {
	const commit = 'a'.repeat(40);
	const version = '0.1.0-' + commit + '.1797787416437';
	const key = (id: string, v = version) => appCommentVersionId({ id, version: v });
	expect(key('production')).toContain(commit);
	expect(key('production')!.length).toBeLessThanOrEqual(64);
	expect(key('production')).not.toEqual(key('staging'));
	expect(key('production')).not.toEqual(key('production', version.slice(0, -1) + '8'));
	expect(key('staging', 'v1.0')).toBe('staging::v1.0');
	expect(key('production', 'z'.repeat(65))).toBeNull();
});
