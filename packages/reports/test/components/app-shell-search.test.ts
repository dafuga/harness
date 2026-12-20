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
	SEARCH_OPENED_LAST_KEY,
	createSearchFactory
} from '../../src/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchResultItem,
	SearchStorage
} from '../../src/lib/projects-sessions/hub-home/SearchFactory.types';
import type { HubPageId } from '../../src/components/projects-sessions/hub-home/hubPagesShell.types';

function memoryStorage(): SearchStorage & { dump: () => Record<string, string> } {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => void map.set(key, value),
		dump: () => Object.fromEntries(map.entries())
	};
}

function keyEvent(key: string, mods: Partial<KeyboardEvent> = {}): KeyboardEvent {
	return {
		key,
		metaKey: false,
		ctrlKey: false,
		altKey: false,
		preventDefault: vi.fn(),
		...mods
	} as unknown as KeyboardEvent;
}

const baseShellProps = {
	activePage: 'home' as HubPageId,
	scope: 'both' as const,
	alerts: { overloaded: 0, needsYou: 1, remindersDue: 0 },
	onNavigate: () => {},
	onScopeChange: () => {},
	onOpenVault: () => {}
};

test('AppShell renders Search triggers and keeps SearchWindow closed by default', () => {
	const { body } = render(AppShell, { props: baseShellProps });
	expect(body).toContain('data-action="search"');
	expect(body).toContain('aria-keyshortcuts="Meta+K Control+K"');
	expect(body).not.toContain('data-part="SearchWindow"');
});

test('AppShell opens SearchWindow with sanitized openedLast from real SearchFactory', () => {
	const storage = memoryStorage();
	const factory = createSearchFactory({ storage });
	for (let i = 0; i < 6; i += 1) {
		factory.openResult({
			id: `v-${i}`,
			kind: 'vault',
			title: `Secret Name ${i}`,
			subtitle: 'must-not-leak',
			snippet: 'raw-secret-token'
		} as SearchResultItem);
	}
	const { body } = render(AppShell, {
		props: { ...baseShellProps, searchFactory: factory, searchOpen: true }
	});
	expect(body).toContain('data-part="SearchWindow"');
	expect(body).toContain('data-search-mode="opened-last"');
	expect(body).toContain('Secret Name 5');
	expect(body).toContain('Secret Name 1');
	expect(body).not.toContain('Secret Name 0');
	expect(body).not.toContain('must-not-leak');
	expect(body).not.toContain('raw-secret-token');
});

test('SearchShellState opens via Cmd+K/Ctrl+K, ignores Alt+K, closes, and guards stale replies', async () => {
	const storage = memoryStorage();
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
	const factory = createSearchFactory({ searchRemote: slowRemote, storage });
	const state = new SearchShellState({
		getFactory: () => factory,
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
	expect(ctrlK.preventDefault).toHaveBeenCalledTimes(1);
});

test('SearchShellState navigates using existing callbacks and strips private Vault fields', async () => {
	const storage = memoryStorage();
	const onNavigate = vi.fn();
	const onOpenVault = vi.fn();
	const factory = createSearchFactory({
		storage,
		searchRemote: async () => ({
			results: [
				{
					id: 'v-1',
					kind: 'vault',
					title: 'Deploy Key',
					route: '/tasks/do-not-follow',
					subtitle: 'password=123',
					snippet: 'secret-value'
				},
				{ id: 's-1', kind: 'schedules', title: 'Daily digest', route: '/schedules/s-1' }
			]
		})
	});
	const state = new SearchShellState({
		getFactory: () => factory,
		getMockMode: () => false,
		getInitialOpen: () => true,
		getCallbacks: () => ({ onNavigate, onOpenVault })
	});

	await state.run('d', 'all');
	const vaultItem = state.resultsByKind.vault?.[0];
	expect(vaultItem).toBeDefined();
	expect(JSON.stringify(vaultItem)).not.toContain('password=123');
	expect(JSON.stringify(vaultItem)).not.toContain('secret-value');

	state.openResult(vaultItem!);
	expect(state.open).toBe(false);
	expect(onOpenVault).toHaveBeenCalledTimes(1);
	expect(onNavigate).not.toHaveBeenCalled();
	expect(storage.dump()[SEARCH_OPENED_LAST_KEY]).not.toContain('password=123');

	const schedItem = state.resultsByKind.schedules?.[0];
	state.openResult(schedItem!);
	expect(onNavigate).toHaveBeenCalledWith('reminders');
});

test('resolveSearchNavigation maps all kinds safely and rejects external URLs', () => {
	expect(resolveSearchNavigation({ id: '1', kind: 'parts', title: 'SearchWindow' })).toEqual({
		action: 'navigate',
		page: 'projects'
	});
	expect(resolveSearchNavigation({ id: '2', kind: 'comments', title: 'Review note' })).toEqual({
		action: 'navigate',
		page: 'tasks'
	});
	const ext = { id: '3', kind: 'plans' as const, title: 'Plan', route: 'https://evil.example/x' };
	expect(resolveSearchNavigation(ext)).toEqual({ action: 'navigate', page: 'plans' });
	const proto = { id: '4', kind: 'tasks' as const, title: 'Task', route: '//evil.example/x' };
	expect(resolveSearchNavigation(proto)).toEqual({ action: 'navigate', page: 'tasks' });
	const onNavigate = vi.fn();
	const onOpenVault = vi.fn();
	navigateSearchResult(
		{ id: '5', kind: 'vault', title: 'API key', route: '/settings' },
		{ onNavigate, onOpenVault }
	);
	expect(onOpenVault).toHaveBeenCalledTimes(1);
	expect(onNavigate).not.toHaveBeenCalled();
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
		storage: memoryStorage()
	});
	const result = await factory.search({ text: 'secret', kind: 'all' });
	expect(result.offlineFallback).toBe(true);
	expect(result.groups).toEqual([]);
	expect(result.error).toBe('SERVER_OFFLINE');
});
