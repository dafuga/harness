import { expect, it, vi } from 'vitest';
import { browserApi } from '../../src/routes/browserApi';
import { readProjectParts } from '../../../reports/src/lib/projects-sessions/hub-home/ProjectsFactory.read';

const empty = { pages: [], components: [], factories: [] };

it('reads the list through the client transport, keeping its request', async () => {
	const fetcher = vi.fn(async () => Response.json(empty));
	const api = browserApi(fetcher as unknown as typeof fetch);
	await api.get('/api/explore');
	await readProjectParts(api.transport!);
	const [before, after] = fetcher.mock.calls as unknown as [string, RequestInit][];
	expect(after[0]).toBe(before[0]);
	const { signal: a, body, ...old } = before[1];
	const { signal: b, ...now } = after[1];
	expect(now).toEqual({ ...old, redirect: 'error' });
	expect([a, b].map((s) => s instanceof AbortSignal)).toEqual([true, true]);
});

it.each([401, 403, 404, 503])('refuses a %i as the client does', async (status) => {
	const failed = vi.fn();
	const fetcher = vi.fn(async () => Response.json({ error: 'E' }, { status }));
	const api = browserApi(fetcher as unknown as typeof fetch, failed);
	const before = await api.get('/api/explore').catch((error: unknown) => error);
	const after = await readProjectParts(api.transport!).catch((error: unknown) => error);
	expect(after).toEqual(before);
	expect(after).toMatchObject({ status, code: 'E' });
	expect(failed).toHaveBeenCalledTimes(2);
});

it('reports no answer as the client does', async () => {
	const api = browserApi((async () => {
		throw new TypeError('offline');
	}) as unknown as typeof fetch);
	await expect(readProjectParts(api.transport!)).rejects.toMatchObject({ status: 0, code: '' });
});
