// @harness-uid u_nlcltst3ab
import { expect, it } from 'vitest';
import type {
	HomeListsSource,
	HubList,
	HubListWireMutation,
	HubListsSnapshot
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import {
	HUB_LISTS_PATH,
	readCachedLists,
	writeCachedLists
} from '../../src/utils/projects-sessions/nativeListsBridge';
import { createNativeListsClient } from '../../src/utils/projects-sessions/nativeListsClient.svelte';

const NOW = '2026-11-30T10:00:00.000Z';

function list(): HubList {
	return {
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
		items: [
			{
				id: 'item-1',
				text: 'Milk',
				done: false,
				order: 0,
				createdAt: NOW,
				createdBy: { kind: 'owner', id: 'owner', name: 'Owner' }
			}
		],
		createdAt: NOW,
		updatedAt: NOW,
		lastChangeText: 'Created',
		allDoneAt: null
	};
}

function snapshot(revision: number): HubListsSnapshot {
	return { mock: false, revision, nowIso: NOW, lists: [list()], receipts: [] };
}

function memoryStorage(): Storage {
	const data = new Map<string, string>();
	return {
		get length() {
			return data.size;
		},
		clear: () => data.clear(),
		getItem: (key: string) => data.get(key) ?? null,
		key: (index: number) => [...data.keys()][index] ?? null,
		removeItem: (key: string) => {
			data.delete(key);
		},
		setItem: (key: string, value: string) => {
			data.set(key, value);
		}
	} as Storage;
}

/** A fake bridge source whose read and write outcomes each test can change. */
function fakeSource(start: HubListsSnapshot) {
	const writes: HubListWireMutation[] = [];
	const state: { current: HubListsSnapshot; readError: Error | null; writeError: Error | null } = {
		current: start,
		readError: null,
		writeError: null
	};
	const source: HomeListsSource = {
		async read() {
			if (state.readError) throw state.readError;
			return state.current;
		},
		async write(payload) {
			writes.push(payload);
			if (state.writeError) throw state.writeError;
			state.current = snapshot(state.current.revision + 1);
			return state.current;
		}
	};
	return { source, writes, state };
}

it('reads from the source, sends toggle-item with expectedRevision, and caches', async () => {
	const storage = memoryStorage();
	const { source, writes } = fakeSource(snapshot(3));
	const client = createNativeListsClient(() => source, { userId: 'u1', storage });

	await client.load();
	expect(client.snapshot?.revision).toBe(3);
	expect(client.offline).toBe(false);

	await client.actions.toggleItem('list-1', 'item-1');
	expect(writes).toEqual([
		{ action: 'toggle-item', listId: 'list-1', itemId: 'item-1', expectedRevision: 3 }
	]);
	expect(client.snapshot?.revision).toBe(4);
	expect(client.offline).toBe(false);
	expect(readCachedLists(storage, 'u1')?.revision).toBe(4);
});

it('shows the last cached snapshot with offline true when the bridge rejects', async () => {
	const storage = memoryStorage();
	writeCachedLists(storage, 'u1', snapshot(7));
	const { source, state } = fakeSource(snapshot(9));
	state.readError = new TypeError('offline');
	const client = createNativeListsClient(() => source, { userId: 'u1', storage });

	await client.load();
	expect(client.snapshot?.revision).toBe(7);
	expect(client.offline).toBe(true);
	expect(client.error).toBe('offline');

	state.readError = null;
	await client.load();
	expect(client.offline).toBe(false);
	expect(client.snapshot?.revision).toBe(9);
});

it('keeps the in-memory snapshot when a later read fails', async () => {
	const { source, state } = fakeSource(snapshot(2));
	const client = createNativeListsClient(() => source, { storage: null });
	await client.load();
	state.readError = new TypeError('offline');
	await client.load();
	expect(client.snapshot?.revision).toBe(2);
	expect(client.offline).toBe(true);
});

it('falls back to the cache when no source is available', async () => {
	const storage = memoryStorage();
	writeCachedLists(storage, 'owner', snapshot(5));
	const client = createNativeListsClient(() => undefined, { storage });
	await client.load();
	expect(client.snapshot?.revision).toBe(5);
	expect(client.offline).toBe(true);
});

it('refuses writes while offline and does not call the source', async () => {
	const { source, writes, state } = fakeSource(snapshot(1));
	const client = createNativeListsClient(() => source, { storage: null });
	await client.load();
	state.readError = new TypeError('offline');
	await client.load();

	const result = await client.actions.addItems('list-1', ['Eggs']);
	expect(result).toBeNull();
	expect(writes).toHaveLength(0);
	expect(client.offline).toBe(true);
	expect(client.snapshot?.revision).toBe(1);
});

it('goes offline and keeps the snapshot when a write fails at the network', async () => {
	const { source, state } = fakeSource(snapshot(4));
	const client = createNativeListsClient(() => source, { storage: null });
	await client.load();
	state.writeError = new TypeError('network down');

	const result = await client.mutate({ action: 'mark-seen', listId: 'list-1' });
	expect(result).toBeNull();
	expect(client.offline).toBe(true);
	expect(client.error).toBe('network down');
	expect(client.snapshot?.revision).toBe(4);
});

it('reloads the snapshot after a 409 revision conflict', async () => {
	const { source, state } = fakeSource(snapshot(4));
	const client = createNativeListsClient(() => source, { storage: null });
	await client.load();
	state.current = snapshot(9);
	state.writeError = Object.assign(new Error('conflict'), { status: 409 });

	await client.actions.addItems('list-1', ['Bread']);
	expect(client.snapshot?.revision).toBe(9);
	expect(client.offline).toBe(false);
});

it('reads the cache back only for a usable stored snapshot', () => {
	const storage = memoryStorage();
	expect(readCachedLists(storage, 'u1')).toBeNull();
	storage.setItem('harness.hub-lists.native.v1:u1', '{not json');
	expect(readCachedLists(storage, 'u1')).toBeNull();
	storage.setItem('harness.hub-lists.native.v1:u1', JSON.stringify({ revision: 'x' }));
	expect(readCachedLists(storage, 'u1')).toBeNull();
	expect(readCachedLists(null, 'u1')).toBeNull();
});

it('uses the shared Hub Lists path', () => {
	expect(HUB_LISTS_PATH).toBe('/api/hub-lists');
});
