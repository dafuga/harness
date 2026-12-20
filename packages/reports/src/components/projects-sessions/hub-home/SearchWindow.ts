import {
	SEARCH_INDEX_BEHIND_NOTICE,
	SEARCH_KIND_LABELS,
	SEARCH_NO_MATCHES_NOTICE,
	SEARCH_OFFLINE_EMPTY_NOTICE,
	SEARCH_OFFLINE_NOTICE,
	SEARCH_OPENED_LAST_LIMIT,
	sanitizeSearchResultItem
} from '../../../lib/projects-sessions/hub-home/SearchFactory';
import {
	SEARCH_KINDS,
	type SearchFactoryDeps,
	type SearchKind,
	type SearchKindFilter,
	type SearchOpenedItem,
	type SearchRemoteResponse,
	type SearchResultGroup,
	type SearchResultItem
} from '../../../lib/projects-sessions/hub-home/SearchFactory.types';
import type { HubPageId } from './hubPagesShell.types';
import type {
	SearchFilterOption,
	SearchNavigationTarget,
	SearchWindowDisplayState
} from './SearchWindow.types';

export const DEFAULT_SEARCH_UNAVAILABLE_MESSAGE = 'Search is unavailable right now.';
export const DEFAULT_SEARCH_EMPTY_MESSAGE =
	'Search tasks, pages and parts, plans, agents, comments, schedules, Vault names and settings.';
export const DEFAULT_SEARCH_LOADING_MESSAGE = 'Searching across projects…';

export const SEARCH_FILTER_OPTIONS: readonly SearchFilterOption[] = [
	{ id: 'all', label: 'All' },
	...SEARCH_KINDS.map((kind) => ({ id: kind, label: SEARCH_KIND_LABELS[kind] }))
];

/** Returns true for the global keyboard shortcut (Cmd+K or Ctrl+K). */
export function isSearchShortcut(event: {
	key: string;
	metaKey?: boolean;
	ctrlKey?: boolean;
	altKey?: boolean;
}): boolean {
	if (event.altKey) return false;
	return event.key.toLowerCase() === 'k' && Boolean(event.metaKey || event.ctrlKey);
}

/** Formats the quiet secondary metadata line for a search result row without leaking Vault secrets. */
export function formatSearchRowMeta(item: SearchResultItem | SearchOpenedItem): string {
	const parts: string[] = [SEARCH_KIND_LABELS[item.kind]];
	if (item.project) parts.push(item.project);
	if (item.kind !== 'vault' && 'subtitle' in item && item.subtitle) parts.push(item.subtitle);
	return parts.join(' · ');
}

function buildVisibleGroups(
	resultsByKind: Partial<Record<SearchKind, SearchResultItem[]>> | undefined,
	kindFilter: SearchKindFilter
): SearchResultGroup[] {
	if (!resultsByKind) return [];
	return SEARCH_KINDS.flatMap((kind) => {
		if (kindFilter !== 'all' && kind !== kindFilter) return [];
		const rawItems = resultsByKind[kind];
		if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
		return [
			{ kind, label: SEARCH_KIND_LABELS[kind], items: rawItems.map(sanitizeSearchResultItem) }
		];
	});
}

function resolveQuietNotice(
	input: { offlineFallback?: boolean; indexBehind?: boolean; statusMessage?: string },
	hasResults: boolean
): string | null {
	if (input.statusMessage?.trim()) return input.statusMessage.trim();
	if (input.offlineFallback) return hasResults ? SEARCH_OFFLINE_NOTICE : null;
	return input.indexBehind ? SEARCH_INDEX_BEHIND_NOTICE : null;
}

function unavailableText(value: string | boolean): string {
	return typeof value === 'string' && value.trim()
		? value.trim()
		: DEFAULT_SEARCH_UNAVAILABLE_MESSAGE;
}

function emptyState(
	mode: SearchWindowDisplayState['mode'],
	emptyText: string,
	quietNotice: string | null
): SearchWindowDisplayState {
	return { mode, groups: [], flatItems: [], emptyText, quietNotice };
}

function openedLastItems(
	items: readonly SearchOpenedItem[] | undefined,
	kind: SearchKindFilter
): SearchOpenedItem[] {
	return (items ?? [])
		.filter((item) => kind === 'all' || item.kind === kind)
		.slice(0, SEARCH_OPENED_LAST_LIMIT);
}

/** Resolves which SearchWindow state renders; missing data never falls back to sample work. */
export function resolveSearchWindowState(input: {
	text?: string;
	kind?: SearchKindFilter;
	resultsByKind?: Partial<Record<SearchKind, SearchResultItem[]>>;
	openedLast?: readonly SearchOpenedItem[];
	loading?: boolean;
	offlineFallback?: boolean;
	indexBehind?: boolean;
	unavailable?: string | boolean;
	statusMessage?: string;
}): SearchWindowDisplayState {
	const text = (input.text ?? '').trim();
	const kind: SearchKindFilter = input.kind ?? 'all';
	const groups = buildVisibleGroups(input.resultsByKind, kind);
	const quietNotice = resolveQuietNotice(input, groups.length > 0);
	if (input.unavailable)
		return emptyState('unavailable', unavailableText(input.unavailable), quietNotice);
	if (input.loading) return emptyState('loading', DEFAULT_SEARCH_LOADING_MESSAGE, quietNotice);
	if (text && groups.length > 0) {
		return {
			mode: 'results',
			groups,
			flatItems: groups.flatMap((g) => g.items),
			emptyText: '',
			quietNotice
		};
	}
	if (text) {
		const msg = input.offlineFallback ? SEARCH_OFFLINE_EMPTY_NOTICE : SEARCH_NO_MATCHES_NOTICE;
		return emptyState('no-matches', msg, quietNotice);
	}
	const opened = openedLastItems(input.openedLast, kind);
	if (opened.length > 0) {
		return { mode: 'opened-last', groups: [], flatItems: opened, emptyText: '', quietNotice };
	}
	return emptyState('empty', DEFAULT_SEARCH_EMPTY_MESSAGE, quietNotice);
}

/** Moves the highlighted keyboard row index within [0, count - 1]. */
export function moveActiveResultIndex(current: number, delta: number, count: number): number {
	if (count <= 0) return -1;
	if (current < 0) return delta >= 0 ? 0 : count - 1;
	return (current + delta + count) % count;
}

const ROUTE_PAGE_MAP: Readonly<Record<string, HubPageId>> = {
	home: 'home',
	tasks: 'tasks',
	reminders: 'reminders',
	schedules: 'reminders',
	agents: 'agents',
	projects: 'projects',
	parts: 'projects',
	plans: 'plans',
	settings: 'settings'
};

const KIND_PAGE_MAP: Readonly<Record<SearchKind, SearchNavigationTarget>> = {
	tasks: { action: 'navigate', page: 'tasks' },
	parts: { action: 'navigate', page: 'projects' },
	plans: { action: 'navigate', page: 'plans' },
	agents: { action: 'navigate', page: 'agents' },
	comments: { action: 'navigate', page: 'tasks' },
	schedules: { action: 'navigate', page: 'reminders' },
	vault: { action: 'vault' },
	settings: { action: 'navigate', page: 'settings' }
};

/** Maps a search hit to an existing AppShell navigation callback, rejecting external URLs. */
export function resolveSearchNavigation(
	item: SearchResultItem | SearchOpenedItem
): SearchNavigationTarget {
	if (item.kind === 'vault') return { action: 'vault' };
	const route = item.route?.trim() ?? '';
	if (route.startsWith('/') && !route.startsWith('//')) {
		const segment = route.slice(1).split(/[/?#]/)[0]?.toLowerCase() ?? '';
		if (segment === 'vault') return { action: 'vault' };
		const page = ROUTE_PAGE_MAP[segment];
		if (page) return { action: 'navigate', page };
	}
	return KIND_PAGE_MAP[item.kind];
}

/** Dispatches a search hit using AppShell's existing navigation and vault callbacks. */
export function navigateSearchResult(
	item: SearchResultItem | SearchOpenedItem,
	callbacks: { onNavigate: (page: HubPageId) => void; onOpenVault?: () => void }
): SearchNavigationTarget {
	const target = resolveSearchNavigation(item);
	if (target.action === 'vault') callbacks.onOpenVault?.();
	else callbacks.onNavigate(target.page);
	return target;
}

/** Calls GET /api/search via fetch; throws on error or non-OK so SearchFactory fails closed. */
export function createHubSearchRemote(
	fetcher: typeof fetch = fetch
): NonNullable<SearchFactoryDeps['searchRemote']> {
	return async ({ text, kind, limitPerKind }) => {
		const params = new URLSearchParams({ q: text, kind: kind ?? 'all' });
		if (limitPerKind) params.set('limit', String(limitPerKind));
		const response = await fetcher(`/api/search?${params.toString()}`, {
			method: 'GET',
			headers: { accept: 'application/json' },
			credentials: 'same-origin'
		});
		if (!response.ok) throw new Error(`Search request failed (${response.status})`);
		const data = (await response.json()) as unknown;
		if (!data || typeof data !== 'object') throw new Error('Invalid search response');
		return data as SearchRemoteResponse;
	};
}
