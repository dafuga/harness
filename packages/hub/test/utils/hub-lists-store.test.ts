import { afterEach, describe, expect, test, vi } from 'vitest';
import {
	countDueLists,
	summarizeListsForScope
} from '$reports/lib/projects-sessions/hub-home/hubLists';
import type { HubListAction } from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { HubListsMockStore } from '../../src/lib/projects-sessions/HubListsMockStore';
import { HubListsR2Store } from '../../src/lib/projects-sessions/HubListsR2Store';
import { HubListsStoreError } from '../../src/lib/projects-sessions/HubListsStoreError';
import {
	createListsMockFixture,
	LISTS_MOCK_NOW_ISO
} from '../../src/lib/projects-sessions/listsMockFixtures';

/** The kind of store error a promise rejects with, or 'none' when it resolves. */
async function errorKind(run: () => Promise<unknown>): Promise<string> {
	try {
		await run();
		return 'none';
	} catch (cause) {
		return cause instanceof HubListsStoreError ? cause.kind : 'unexpected';
	}
}

/** Stands in for a live adapter. Mock mode must never reach it. */
const tripwire = (kind: string) => {
	throw new Error(`a real adapter was called in mock mode: ${kind}`);
};

const addCream = (): HubListAction => ({
	action: 'add-items',
	listId: 'groceries',
	texts: ['Cream']
});

const createTrip = (): HubListAction => ({
	action: 'create-list',
	name: 'Trip',
	area: 'personal',
	showOnHome: true,
	due: null,
	allowedAgentIds: []
});

function memoryBucket() {
	const objects = new Map<string, string>();
	const bucket = {
		get: async (key: string) => {
			const body = objects.get(key);
			return body === undefined ? null : { text: async () => body };
		},
		put: async (key: string, body: string) => {
			objects.set(key, body);
		}
	};
	return { objects, bucket: bucket as unknown as Pick<R2Bucket, 'get' | 'put'> };
}

function fakeAccountSync() {
	const calls: { url: string; body: unknown }[] = [];
	const stub = {
		fetch: async (url: string, init: RequestInit) => {
			calls.push({ url, body: JSON.parse(String(init.body)) });
			return new Response('ok');
		}
	};
	const accounts = { idFromName: (name: string) => name, get: () => stub };
	return { calls, accounts: accounts as unknown as DurableObjectNamespace };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('initial mock fixture', () => {
	test('matches the PR 679 counts, due-now list, and Family items', () => {
		const snapshot = createListsMockFixture('owner');
		const all = summarizeListsForScope(snapshot.lists, 'both');
		const personal = summarizeListsForScope(snapshot.lists, 'personal');
		expect(all.label).toBe('9 lists · 4 on Home · 55 items left');
		expect(personal.label).toBe('5 lists · 2 on Home · 40 items left');
		expect(countDueLists(snapshot.lists, Date.parse(LISTS_MOCK_NOW_ISO))).toBe(1);
		const groceries = snapshot.lists.find((list) => list.id === 'groceries');
		const fromFamily = groceries?.items.filter((item) => item.isNewForOwner) ?? [];
		expect(fromFamily.map((item) => item.text)).toEqual(['Oat milk', 'Candles for Saturday']);
		expect(snapshot.mock).toBe(true);
	});
});

describe('mock store mutations', () => {
	test('mutates deterministically, logs with [MOCK], and makes zero real calls', async () => {
		const logs: string[] = [];
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const store = new HubListsMockStore({
			onLog: (line) => logs.push(line),
			onRealCall: tripwire
		});
		await store.mutate('owner', createTrip());
		await store.mutate('owner', addCream());
		const toggled = await store.mutate('owner', {
			action: 'toggle-item',
			listId: 'groceries',
			itemId: 'groceries-i1',
			done: true
		});
		const agent = await store.triggerFakeAgentAdd();
		const receipt = agent.receipts.find((entry) => entry.itemTexts.includes('Lemons'));
		await store.mutate('owner', { action: 'undo-agent-receipt', receiptId: receipt?.id ?? '' });
		expect(toggled.revision).toBe(3);
		expect(logs).toHaveLength(5);
		expect(logs.every((line) => line.startsWith('[MOCK]'))).toBe(true);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	test('refuses an unlisted agent with agent-forbidden', async () => {
		const store = new HubListsMockStore({ onRealCall: tripwire });
		const kind = await errorKind(() =>
			store.mutate('owner', {
				action: 'agent-add-items',
				listId: 'books-to-read',
				agentId: 'birch',
				agentName: 'Birch',
				texts: ['Anything']
			})
		);
		expect(kind).toBe('agent-forbidden');
	});
});

describe('mock store revisions', () => {
	test('rejects a stale expectedRevision with revision-conflict', async () => {
		const store = new HubListsMockStore({ onRealCall: tripwire });
		await store.mutate('owner', addCream(), 0);
		const kind = await errorKind(() => store.mutate('owner', addCream(), 0));
		expect(kind).toBe('revision-conflict');
	});
});

describe('R2 store persistence', () => {
	test('round-trips live lists per owner, isolates owners, and rings ACCOUNT_SYNC', async () => {
		const { objects, bucket } = memoryBucket();
		const sync = fakeAccountSync();
		const store = new HubListsR2Store({
			bucket,
			accounts: sync.accounts,
			now: () => Date.parse(LISTS_MOCK_NOW_ISO)
		});
		const created = await store.mutate('owner-a', createTrip(), 0);
		const reloaded = await store.read('owner-a');
		const otherOwner = await store.read('owner-b');
		expect(created.mock).toBe(false);
		expect(reloaded.lists.map((list) => list.name)).toEqual(['Trip']);
		expect(otherOwner.lists).toEqual([]);
		expect(objects.has('lists/owner/owner-a.json')).toBe(true);
		expect(sync.calls).toEqual([{ url: 'https://sync.internal/changed', body: { topic: 'home' } }]);
	});

	test('a stale revision on the live store throws revision-conflict', async () => {
		const { bucket } = memoryBucket();
		const store = new HubListsR2Store({ bucket, accounts: null });
		await store.mutate('owner-a', createTrip(), 0);
		const kind = await errorKind(() => store.mutate('owner-a', addCream(), 0));
		expect(kind).toBe('revision-conflict');
		expect((await store.read('owner-a')).revision).toBe(1);
	});
});
