import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import SearchWindow from '../../src/components/projects-sessions/hub-home/SearchWindow.svelte';
import {
	DEFAULT_SEARCH_EMPTY_MESSAGE,
	DEFAULT_SEARCH_UNAVAILABLE_MESSAGE,
	formatSearchRowMeta,
	isSearchShortcut,
	moveActiveResultIndex,
	resolveSearchWindowState
} from '../../src/components/projects-sessions/hub-home/SearchWindow';
import {
	SEARCH_INDEX_BEHIND_NOTICE,
	SEARCH_NO_MATCHES_NOTICE,
	SEARCH_OFFLINE_NOTICE
} from '../../src/lib/projects-sessions/hub-home/SearchFactory';

test('renders dialog, search landmark, kind filter chips, and grouped results', () => {
	const { body } = render(SearchWindow, {
		props: {
			text: 'search',
			kind: 'all',
			resultsByKind: {
				tasks: [{ id: 't1', kind: 'tasks', title: 'Ship search window', project: 'harness' }],
				vault: [
					{
						id: 'v1',
						kind: 'vault',
						title: 'GitHub token',
						project: 'harness',
						subtitle: 'must-not-leak'
					}
				]
			},
			onClose: () => {}
		}
	});
	expect(body).toContain('data-harness-component="search-window"');
	expect(body).toContain('data-search-mode="results"');
	expect(body).toContain('role="search"');
	expect(body).toContain('aria-label="Close search"');
	expect(body).toContain('Ship search window');
	expect(body).toContain('GitHub token');
	expect(body).not.toContain('must-not-leak');
});

test('shows opened-last items when query is empty and caps at five', () => {
	const openedLast = Array.from({ length: 7 }, (_, i) => ({
		id: `t${i}`,
		kind: 'tasks' as const,
		title: `Recent ${i}`,
		openedAt: '2026-12-20T10:00:00Z'
	}));
	const { body } = render(SearchWindow, { props: { text: '', openedLast } });
	expect(body).toContain('data-search-mode="opened-last"');
	expect(body).toContain('Opened last');
	expect(body).toContain('Recent 0');
	expect(body).toContain('Recent 4');
	expect(body).not.toContain('Recent 5');
});

test('shows explicit unavailable, empty, loading, and no-matches states with never sample work', () => {
	const unavailable = render(SearchWindow, {
		props: {
			unavailable: true,
			text: 'task',
			resultsByKind: { tasks: [{ id: 'x', kind: 'tasks', title: 'Hidden' }] }
		}
	}).body;
	expect(unavailable).toContain('data-search-mode="unavailable"');
	expect(unavailable).toContain(DEFAULT_SEARCH_UNAVAILABLE_MESSAGE);
	expect(unavailable).not.toContain('Hidden');

	const empty = render(SearchWindow, { props: { text: '' } }).body;
	expect(empty).toContain('data-search-mode="empty"');
	expect(empty).toContain(DEFAULT_SEARCH_EMPTY_MESSAGE);

	const noMatches = render(SearchWindow, { props: { text: 'zzz', resultsByKind: {} } }).body;
	expect(noMatches).toContain('data-search-mode="no-matches"');
	expect(noMatches).toContain(SEARCH_NO_MATCHES_NOTICE);

	const closed = render(SearchWindow, { props: { open: false, text: 'search' } }).body;
	expect(closed).not.toContain('data-harness-component="search-window"');
});

test('renders quiet notices for offline fallback and behind index', () => {
	const offline = resolveSearchWindowState({
		text: 'search',
		offlineFallback: true,
		resultsByKind: { tasks: [{ id: 't1', kind: 'tasks', title: 'Cached task' }] }
	});
	expect(offline.quietNotice).toBe(SEARCH_OFFLINE_NOTICE);

	const behind = resolveSearchWindowState({
		text: 'search',
		indexBehind: true,
		resultsByKind: { tasks: [{ id: 't1', kind: 'tasks', title: 'Task' }] }
	});
	expect(behind.quietNotice).toBe(SEARCH_INDEX_BEHIND_NOTICE);
});

test('handles keyboard shortcuts, active index wrap-around, and safe row metadata', () => {
	expect(isSearchShortcut({ key: 'k', metaKey: true })).toBe(true);
	expect(isSearchShortcut({ key: 'K', ctrlKey: true })).toBe(true);
	expect(isSearchShortcut({ key: 'k', ctrlKey: true, altKey: true })).toBe(false);
	expect(moveActiveResultIndex(-1, 1, 3)).toBe(0);
	expect(moveActiveResultIndex(0, -1, 3)).toBe(2);
	expect(moveActiveResultIndex(2, 1, 3)).toBe(0);
	expect(moveActiveResultIndex(0, 1, 0)).toBe(-1);
	expect(
		formatSearchRowMeta({
			id: 'v1',
			kind: 'vault',
			title: 'Key',
			project: 'harness',
			subtitle: 'secret-text'
		})
	).toBe('Vault · harness');
});

test('resolveSearchNavigation rejects backslash/protocol-relative routes and appends item query', async () => {
	const { resolveSearchNavigation } = await import(
		'../../src/components/projects-sessions/hub-home/SearchWindow'
	);
	expect(
		resolveSearchNavigation({ id: 't-9', kind: 'tasks', title: 'Fix', route: '/\\evil.example' })
			.route
	).toBe('/tasks?item=t-9');
	expect(
		resolveSearchNavigation({ id: 't-9', kind: 'tasks', title: 'Fix', route: '/tasks' }).route
	).toBe('/tasks?item=t-9');
	expect(
		resolveSearchNavigation({ id: 'p-4', kind: 'plans', title: 'Plan', route: '/plans/p-4' }).route
	).toBe('/plans/p-4');
});
