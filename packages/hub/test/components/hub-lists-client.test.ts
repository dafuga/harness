import { expect, test } from 'vitest';
import type {
	HubList,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { createHubListsClient } from '../../src/components/projects-sessions/hubListsClient.svelte';

const KEY = 'harness.hub.lists.v1:owner';

const list: HubList = {
	id: 'list-1',
	name: 'Groceries',
	area: 'personal',
	ownerId: 'owner',
	members: [],
	sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
	showOnHome: true,
	homeOrder: 0,
	due: null,
	allowedAgentIds: [],
	items: [],
	createdAt: '2026-11-30T09:00:00.000Z',
	updatedAt: '2026-11-30T09:00:00.000Z',
	lastChangeText: 'Created',
	allDoneAt: null
};

function snapshotOf(revision: number): HubListsSnapshot {
	return {
		mock: true,
		revision,
		nowIso: '2026-11-30T10:00:00.000Z',
		lists: [list],
		receipts: []
	};
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

/** A fetch stand-in that records each call and answers with the queued responses in order. */
function fakeFetch(...responses: Array<Response | Error>) {
	const calls: { url: string; init?: RequestInit }[] = [];
	const queue = [...responses];
	const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
		calls.push({ url: String(url), init });
		const next = queue.shift();
		if (next instanceof Error) throw next;
		return next ?? json({ error: 'unexpected call' }, 500);
	}) as unknown as typeof fetch;
	return { fetcher, calls };
}

function memoryStorage(seed: Record<string, string> = {}): Storage {
	const values = new Map(Object.entries(seed));
	return {
		get length() {
			return values.size;
		},
		clear: () => values.clear(),
		getItem: (key: string) => values.get(key) ?? null,
		key: (index: number) => [...values.keys()][index] ?? null,
		removeItem: (key: string) => {
			values.delete(key);
		},
		setItem: (key: string, value: string) => {
			values.set(key, value);
		}
	} as unknown as Storage;
}

// state: client-load-and-cache
test('load() stores the fetched snapshot and caches it in localStorage', async () => {
	const storage = memoryStorage();
	const { fetcher, calls } = fakeFetch(json(snapshotOf(3)));
	const client = createHubListsClient({ fetcher, storage });
	await client.load();
	expect(calls[0]?.url).toBe('/api/hub-lists');
	expect(calls[0]?.init?.credentials).toBe('include');
	expect(client.snapshot?.revision).toBe(3);
	expect(client.snapshot?.lists[0]?.name).toBe('Groceries');
	expect(client.offline).toBe(false);
	expect(client.error).toBeNull();
	expect(JSON.parse(storage.getItem(KEY) ?? 'null')).toEqual(snapshotOf(3));
});

// state: client-offline-fallback
test('a rejected fetch restores the cached snapshot read-only with offline set', async () => {
	const storage = memoryStorage({ [KEY]: JSON.stringify(snapshotOf(2)) });
	const { fetcher, calls } = fakeFetch(new TypeError('Failed to fetch'));
	const client = createHubListsClient({ fetcher, storage });
	await client.load();
	expect(client.snapshot?.revision).toBe(2);
	expect(client.offline).toBe(true);
	expect(client.error).toMatch(/offline/i);
	const result = await client.actions.addItems('list-1', ['eggs']);
	expect(result).toBeNull();
	expect(calls).toHaveLength(1);
	expect(client.snapshot?.revision).toBe(2);
});

test('a rejected fetch with no cache leaves no snapshot and reports offline', async () => {
	const { fetcher } = fakeFetch(new TypeError('Failed to fetch'));
	const client = createHubListsClient({ fetcher, storage: null });
	await client.load();
	expect(client.snapshot).toBeNull();
	expect(client.offline).toBe(true);
	expect(client.error).toMatch(/no lists are saved/);
});

test('a server error keeps the current snapshot and reports the load failure', async () => {
	const { fetcher } = fakeFetch(json({ error: 'boom' }, 500));
	const client = createHubListsClient({ fetcher, storage: null });
	await client.load();
	expect(client.snapshot).toBeNull();
	expect(client.offline).toBe(false);
	expect(client.error).toMatch(/could not be loaded/);
});

// state: client-mutate-and-409-reload
test('actions post typed payloads with expectedRevision and reload on a 409 conflict', async () => {
	const { fetcher, calls } = fakeFetch(
		json(snapshotOf(3)),
		json(snapshotOf(4)),
		new Response(null, { status: 409 }),
		json(snapshotOf(5))
	);
	const client = createHubListsClient({ fetcher, storage: memoryStorage() });
	await client.load();

	const added = await client.actions.addItems('list-1', ['milk']);
	expect(added?.revision).toBe(4);
	expect(calls[1]?.init?.method).toBe('POST');
	expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
		action: 'add-items',
		listId: 'list-1',
		texts: ['milk'],
		expectedRevision: 3
	});

	const conflict = await client.actions.toggleItem('list-1', 'item-1', true);
	expect(conflict).toBeNull();
	expect(calls[3]?.url).toBe('/api/hub-lists');
	expect(calls[3]?.init?.method).toBeUndefined();
	expect(client.snapshot?.revision).toBe(5);
	expect(client.error).toMatch(/changed elsewhere/);
});

test('a network failure during a write falls back to the cache and changes nothing', async () => {
	const storage = memoryStorage({ [KEY]: JSON.stringify(snapshotOf(7)) });
	const { fetcher } = fakeFetch(json(snapshotOf(7)), new TypeError('Failed to fetch'));
	const client = createHubListsClient({ fetcher, storage });
	await client.load();
	const result = await client.actions.markSeen('list-1');
	expect(result).toBeNull();
	expect(client.offline).toBe(true);
	expect(client.snapshot?.revision).toBe(7);
	expect(client.error).toMatch(/cannot change/);
});
