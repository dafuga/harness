import { expect, test, vi } from 'vitest';
import {
	SEARCH_INDEX_BEHIND_NOTICE,
	SEARCH_NO_MATCHES_NOTICE,
	SEARCH_NO_MATCHES_SUGGESTION,
	SEARCH_OFFLINE_EMPTY_NOTICE,
	SEARCH_OFFLINE_NOTICE,
	openedLastStorageKey,
	createSearchFactory,
	groupAndRankResults,
	loadOpenedLast,
	recordOpenedItem,
	sanitizeSearchResultItem,
	scoreSearchMatch
} from '../../src/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchResultItem,
	SearchStorage
} from '../../src/lib/projects-sessions/hub-home/SearchFactory.types';

function memoryStorage(): SearchStorage {
	const store = new Map<string, string>();
	return {
		getItem: (key) => store.get(key) ?? null,
		setItem: (key, value) => {
			store.set(key, value);
		}
	};
}

const sampleItems: SearchResultItem[] = [
	{
		id: 't1',
		kind: 'tasks',
		title: 'Ship search index',
		project: 'harness',
		subtitle: 'In progress',
		updatedAt: '2026-12-20T09:00:00Z'
	},
	{
		id: 't2',
		kind: 'tasks',
		title: 'Search',
		project: 'hub',
		updatedAt: '2026-12-20T08:00:00Z'
	},
	{
		id: 'v1',
		kind: 'vault',
		title: 'GitHub deploy key',
		project: 'harness',
		subtitle: 'must-not-leak-subtitle',
		snippet: 'must-not-leak-snippet',
		status: 'must-not-leak-status'
	}
];

test('ranks exact title matches ahead of substring matches and groups by kind', () => {
	expect(scoreSearchMatch(sampleItems[1], 'search')).toBeGreaterThan(
		scoreSearchMatch(sampleItems[0], 'search')
	);
	const groups = groupAndRankResults(sampleItems, 'search');
	expect(groups.map((g) => g.kind)).toEqual(['tasks']);
	expect(groups[0].items.map((item) => item.id)).toEqual(['t2', 't1']);
});

test('strips subtitle, snippet, status, and extra fields from Vault results', () => {
	const raw = {
		...sampleItems[2],
		secret: 'sk-never-show',
		password: 'pw',
		url: 'https://user:pass@example.com'
	} as SearchResultItem;
	const clean = sanitizeSearchResultItem(raw);
	expect(clean).toEqual({
		id: 'v1',
		kind: 'vault',
		title: 'GitHub deploy key',
		project: 'harness'
	});
	expect(scoreSearchMatch(raw, 'must-not-leak')).toBe(0);
	expect(scoreSearchMatch(raw, 'GitHub')).toBeGreaterThan(0);
});

test('filters strictly by kind and persists at most five recently opened items per account with no cross-account history', () => {
	const storage = memoryStorage();
	let openedA = loadOpenedLast(storage, 'acct-a');
	for (let i = 1; i <= 7; i++) {
		openedA = recordOpenedItem(
			{ id: `t${i}`, kind: 'tasks', title: `Task ${i}`, project: 'harness' },
			openedA,
			storage,
			{ nowIso: `2026-12-20T10:0${i}:00Z`, accountId: 'acct-a' }
		);
	}
	expect(openedA.map((item) => item.id)).toEqual(['t7', 't6', 't5', 't4', 't3']);
	const keyA = openedLastStorageKey('acct-a')!;
	expect(JSON.parse(storage.getItem(keyA) ?? '[]')).toHaveLength(5);

	// Account B must never see account A's opened-last history
	expect(loadOpenedLast(storage, 'acct-b')).toEqual([]);
	// Missing accountId never reads or writes shared storage
	expect(openedLastStorageKey(null)).toBeNull();
	expect(loadOpenedLast(storage, null)).toEqual([]);
	recordOpenedItem(
		{ id: 'anon-1', kind: 'tasks', title: 'Anon', project: 'harness' },
		[],
		storage,
		{ nowIso: '2026-12-20T10:20:00Z', accountId: null }
	);
	expect(loadOpenedLast(storage, 'acct-b')).toEqual([]);

	// Re-opening t4 moves it to the front without duplicating, and unsafe routes are dropped
	const deduped = recordOpenedItem(
		{ id: 't4', kind: 'tasks', title: 'Task 4', project: 'harness', route: '/\\evil.example' },
		openedA,
		storage,
		{ nowIso: '2026-12-20T10:15:00Z', accountId: 'acct-a' }
	);
	expect(deduped.map((item) => item.id)).toEqual(['t4', 't7', 't6', 't5', 't3']);
	expect(deduped[0].route).toBeUndefined();
});

test('falls back to cached on-device entries when server is offline and never invents sample work', async () => {
	const offlineWithCache = createSearchFactory({
		searchRemote: vi.fn().mockRejectedValue(new Error('network down')),
		cachedEntries: () => sampleItems,
		storage: memoryStorage()
	});
	const hit = await offlineWithCache.search({ text: 'search' });
	expect(hit.offlineFallback).toBe(true);
	expect(hit.error).toBe('SERVER_OFFLINE');
	expect(hit.notice).toBe(SEARCH_OFFLINE_NOTICE);
	expect(hit.groups[0].items.map((item) => item.id)).toEqual(['t2', 't1']);

	const offlineEmpty = createSearchFactory({
		searchRemote: vi.fn().mockRejectedValue(new Error('offline')),
		cachedEntries: () => []
	});
	const empty = await offlineEmpty.search({ text: 'anything' });
	expect(empty.offlineFallback).toBe(true);
	expect(empty.groups).toEqual([]);
	expect(empty.notice).toBe(SEARCH_OFFLINE_EMPTY_NOTICE);
});

test('reports no matches with suggestion and surfaces index-behind notice', async () => {
	const factory = createSearchFactory({
		searchRemote: vi.fn().mockResolvedValue({ results: sampleItems, indexBehind: true })
	});
	const behind = await factory.search({ text: 'search' });
	expect(behind.indexBehind).toBe(true);
	expect(behind.notice).toBe(SEARCH_INDEX_BEHIND_NOTICE);

	const missing = await factory.search({ text: 'nonexistent-xyz' });
	expect(missing.error).toBe('NO_MATCHES');
	expect(missing.suggestion).toBe(SEARCH_NO_MATCHES_SUGGESTION);
	expect(missing.notice).toBe(SEARCH_NO_MATCHES_NOTICE);
	expect(missing.groups).toEqual([]);
});

test('matches diacritics and boosts tasks ahead of equal-match parts', () => {
	const taskHit: SearchResultItem = { id: 't-e', kind: 'tasks', title: 'Élan launch' };
	const partHit: SearchResultItem = { id: 'p-e', kind: 'parts', title: 'Elan launch' };
	expect(scoreSearchMatch(taskHit, 'elan')).toBeGreaterThan(scoreSearchMatch(partHit, 'elan'));
	expect(scoreSearchMatch(taskHit, 'ÉLAN')).toBe(scoreSearchMatch(taskHit, 'elan'));
});
