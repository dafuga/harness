import { expect, test, vi } from 'vitest';
import { createHubSearchRemote } from '../../src/components/projects-sessions/hub-home/SearchWindow';
import { createSearchFactory } from '../../src/lib/projects-sessions/hub-home/SearchFactory';
import type { SearchStorage } from '../../src/lib/projects-sessions/hub-home/SearchFactory.types';

const memStore = (): SearchStorage => {
	const m = new Map<string, string>();
	return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

test('createHubSearchRemote queries GET /api/search and fails closed without sample work', async () => {
	const okFetch = vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }));
	const remote = createHubSearchRemote(okFetch as unknown as typeof fetch);
	await remote({ text: 'alpha', kind: 'tasks', limitPerKind: 10 });
	expect(okFetch).toHaveBeenCalledWith('/api/search?q=alpha&kind=tasks&limit=10', {
		method: 'GET',
		headers: { accept: 'application/json' },
		credentials: 'same-origin',
		redirect: 'error'
	});

	const deniedFetch = vi.fn(async () => new Response('not found', { status: 404 }));
	const factory = createSearchFactory({
		searchRemote: createHubSearchRemote(deniedFetch as unknown as typeof fetch),
		storage: memStore(),
		accountId: 'acct-a'
	});
	const result = await factory.search({ text: 'secret', kind: 'all' });
	expect(result.offlineFallback).toBe(true);
	expect(result.groups).toEqual([]);
	expect(result.error).toBe('SERVER_OFFLINE');
});
