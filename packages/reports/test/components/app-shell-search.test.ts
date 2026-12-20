import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import AppShell from '../../src/components/projects-sessions/hub-home/AppShell.svelte';
import {
	createHubSearchRemote,
	navigateSearchResult,
	resolveSearchNavigation
} from '../../src/components/projects-sessions/hub-home/SearchWindow';
import { SearchShellState } from '../../src/components/projects-sessions/hub-home/SearchWindow.state.svelte';
import {
	createSearchFactory,
	openedLastStorageKey
} from '../../src/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchResultItem,
	SearchStorage
} from '../../src/lib/projects-sessions/hub-home/SearchFactory.types';
import type { HubPageId } from '../../src/components/projects-sessions/hub-home/hubPagesShell.types';

const memStore = (): SearchStorage & { dump: () => Record<string, string> } => {
	const m = new Map<string, string>();
	return {
		getItem: (k) => m.get(k) ?? null,
		setItem: (k, v) => void m.set(k, v),
		dump: () => Object.fromEntries(m)
	};
};
const keyEvent = (key: string, mods: Partial<KeyboardEvent> = {}) =>
	({
		key,
		metaKey: false,
		ctrlKey: false,
		altKey: false,
		preventDefault: vi.fn(),
		...mods
	}) as unknown as KeyboardEvent;
const baseProps = {
	activePage: 'home' as HubPageId,
	scope: 'both' as const,
	alerts: { overloaded: 0, needsYou: 1, remindersDue: 0 },
	onNavigate: () => {},
	onScopeChange: () => {},
	onOpenVault: () => {}
};

test('AppShell renders Search triggers and keeps SearchWindow closed by default', () => {
	const { body } = render(AppShell, { props: baseProps });
	expect(body).toContain('data-action="search"');
	expect(body).toContain('aria-keyshortcuts="Meta+K Control+K"');
	expect(body).not.toContain('data-part="SearchWindow"');
});

test('AppShell opens SearchWindow with sanitized per-account openedLast', () => {
	const storage = memStore();
	const acctA = createSearchFactory({ storage, accountId: 'acct-a' });
	for (let i = 0; i < 6; i += 1) {
		acctA.openResult({
			id: `v-${i}`,
			kind: 'vault',
			title: `Secret Name ${i}`,
			subtitle: 'must-not-leak',
			snippet: 'raw-secret-token'
		} as SearchResultItem);
	}
	const openA = render(AppShell, {
		props: { ...baseProps, accountId: 'acct-a', searchFactory: acctA, searchOpen: true }
	}).body;
	expect(openA).toContain('data-part="SearchWindow"');
	expect(openA).toContain('data-search-mode="opened-last"');
	expect(openA).toContain('Secret Name 5');
	expect(openA).not.toContain('Secret Name 0');
	expect(openA).not.toContain('must-not-leak');
	expect(openA).not.toContain('raw-secret-token');

	const acctB = createSearchFactory({ storage, accountId: 'acct-b' });
	const openB = render(AppShell, {
		props: { ...baseProps, accountId: 'acct-b', searchFactory: acctB, searchOpen: true }
	}).body;
	expect(openB).toContain('data-search-mode="empty"');
	expect(openB).not.toContain('Secret Name 5');
});

test('SearchShellState opens via Cmd+K/Ctrl+K, ignores Alt+K, closes, and guards stale replies', async () => {
	const storage = memStore();
	let resolveSlow!: (value: { results: SearchResultItem[] }) => void;
	const slowRemote = vi.fn(
		({ text }: { text: string }) =>
			new Promise<{ results: SearchResultItem[] }>((resolve) => {
				if (text === 'slow') resolveSlow = resolve;
				else
					resolve({
						results: [{ id: 't-fast', kind: 'tasks', title: 'Fast match', project: 'harness' }]
					});
			})
	);
	const factory = createSearchFactory({ searchRemote: slowRemote, storage, accountId: 'acct-a' });
	const state = new SearchShellState({
		getFactory: () => factory,
		getAccountId: () => 'acct-a',
		getMockMode: () => false,
		getInitialOpen: () => false,
		getCallbacks: () => ({ onNavigate: vi.fn(), onOpenVault: vi.fn() })
	});

	const altEvent = keyEvent('k', { metaKey: true, altKey: true });
	state.handleKeydown(altEvent);
	expect(state.open).toBe(false);
	expect(altEvent.preventDefault).not.toHaveBeenCalled();

	const cmdK = keyEvent('k', { metaKey: true });
	state.handleKeydown(cmdK);
	expect(state.open).toBe(true);
	expect(cmdK.preventDefault).toHaveBeenCalledTimes(1);

	const slowPromise = state.run('slow', 'all');
	await state.run('fast', 'all');
	expect(state.resultsByKind.tasks?.map((item) => item.id)).toEqual(['t-fast']);
	resolveSlow({ results: [{ id: 't-stale', kind: 'tasks', title: 'Stale match' }] });
	await slowPromise;
	expect(state.resultsByKind.tasks?.map((item) => item.id)).toEqual(['t-fast']);

	state.close();
	expect(state.open).toBe(false);
	const ctrlK = keyEvent('K', { ctrlKey: true });
	state.handleKeydown(ctrlK);
	expect(state.open).toBe(true);
	state.handleKeydown(ctrlK);
	expect(state.open).toBe(false);
});

test('SearchShellState opens exact selected result via onOpenItem and strips Vault secrets', async () => {
	const storage = memStore();
	const onNavigate = vi.fn();
	const onOpenVault = vi.fn();
	const onOpenItem = vi.fn();
	const factory = createSearchFactory({
		storage,
		accountId: 'acct-a',
		searchRemote: async () => ({
			results: [
				{
					id: 'v-1',
					kind: 'vault',
					title: 'Deploy Key',
					route: '/tasks/no',
					subtitle: 'pw=123',
					snippet: 'sec'
				},
				{ id: 's-1', kind: 'schedules', title: 'Daily digest', route: '/schedules?item=s-1' }
			]
		})
	});
	const state = new SearchShellState({
		getFactory: () => factory,
		getAccountId: () => 'acct-a',
		getMockMode: () => false,
		getInitialOpen: () => true,
		getCallbacks: () => ({ onNavigate, onOpenVault, onOpenItem })
	});
	await state.run('d', 'all');
	state.openResult(state.resultsByKind.vault![0]);
	expect(state.open).toBe(false);
	expect(state.selectedItem?.id).toBe('v-1');
	expect(onOpenVault).toHaveBeenCalledTimes(1);
	expect(onNavigate).not.toHaveBeenCalled();
	expect(onOpenItem).toHaveBeenCalledWith(
		expect.objectContaining({
			action: 'vault',
			itemId: 'v-1',
			kind: 'vault',
			route: '/vault?item=v-1'
		}),
		expect.objectContaining({ id: 'v-1', kind: 'vault', title: 'Deploy Key' })
	);
	expect(storage.dump()[openedLastStorageKey('acct-a')!]).not.toContain('pw=123');
	state.openResult(state.resultsByKind.schedules![0]);
	expect(onNavigate).toHaveBeenCalledWith('reminders');
	expect(onOpenItem).toHaveBeenLastCalledWith(
		expect.objectContaining({
			action: 'navigate',
			page: 'reminders',
			itemId: 's-1',
			kind: 'schedules',
			route: '/schedules?item=s-1'
		}),
		expect.objectContaining({ id: 's-1', kind: 'schedules' })
	);
});

test('resolveSearchNavigation builds exact safe routes and rejects external URLs', () => {
	expect(resolveSearchNavigation({ id: '1', kind: 'parts', title: 'SearchWindow' })).toEqual({
		action: 'navigate',
		page: 'projects',
		itemId: '1',
		kind: 'parts',
		route: '/projects?item=1'
	});
	expect(
		resolveSearchNavigation({ id: '3', kind: 'plans', title: 'P', route: 'https://evil.example/x' })
			.route
	).toBe('/plans?item=3');
	expect(
		resolveSearchNavigation({ id: '4', kind: 'tasks', title: 'T', route: '//evil.example/x' }).route
	).toBe('/tasks?item=4');
	const onNavigate = vi.fn();
	const onOpenVault = vi.fn();
	const onOpenItem = vi.fn();
	navigateSearchResult(
		{ id: '5', kind: 'vault', title: 'API key', route: '/settings' },
		{ onNavigate, onOpenVault, onOpenItem }
	);
	expect(onOpenVault).toHaveBeenCalledTimes(1);
	expect(onNavigate).not.toHaveBeenCalled();
	expect(onOpenItem).toHaveBeenCalledTimes(1);
});

test('createHubSearchRemote queries GET /api/search and fails closed without sample work', async () => {
	const okFetch = vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }));
	const remote = createHubSearchRemote(okFetch as unknown as typeof fetch);
	await remote({ text: 'alpha', kind: 'tasks', limitPerKind: 10 });
	expect(okFetch).toHaveBeenCalledWith('/api/search?q=alpha&kind=tasks&limit=10', {
		method: 'GET',
		headers: { accept: 'application/json' },
		credentials: 'same-origin'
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
