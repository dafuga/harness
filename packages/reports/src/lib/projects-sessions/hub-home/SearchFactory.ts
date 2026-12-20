import {
	SEARCH_KINDS,
	type SearchFactoryDeps,
	type SearchKind,
	type SearchKindFilter,
	type SearchOpenedItem,
	type SearchQueryInput,
	type SearchRemoteResponse,
	type SearchResultGroup,
	type SearchResultItem,
	type SearchState,
	type SearchStorage
} from './SearchFactory.types';

export const SEARCH_OPENED_LAST_KEY = 'harness-hub-search-opened-last';
export const SEARCH_OPENED_LAST_KEY_PREFIX = 'harness.hub.searchOpenedLast.';
export const SEARCH_OPENED_LAST_LIMIT = 5;
export const SEARCH_OFFLINE_NOTICE = 'Server is offline — showing saved results from this device.';
export const SEARCH_OFFLINE_EMPTY_NOTICE =
	'Server is offline and no saved results are available on this device.';
export const SEARCH_NO_MATCHES_SUGGESTION = 'Try fewer words.';
export const SEARCH_NO_MATCHES_NOTICE = 'Nothing matches. Try fewer words.';
export const SEARCH_INDEX_BEHIND_NOTICE =
	'Search index is catching up — results may be briefly behind.';
/** Account-scoped storage key for opened-last history; null disables shared persistence. */
export const openedLastStorageKey = (accountId?: string | null): string | null =>
	typeof accountId === 'string' && accountId.trim()
		? `${SEARCH_OPENED_LAST_KEY_PREFIX}${encodeURIComponent(accountId.trim())}`
		: null;

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
	tasks: 'Tasks',
	parts: 'Pages and parts',
	plans: 'Plans',
	agents: 'Agents',
	comments: 'Comments',
	schedules: 'Schedules',
	vault: 'Vault',
	settings: 'Settings'
};
export const isSearchKind = (v: unknown): v is SearchKind =>
	typeof v === 'string' && (SEARCH_KINDS as readonly string[]).includes(v);
const optString = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const trimField = (v: Record<string, unknown>, k: string): string => (optString(v[k]) ?? '').trim();
const SAFE_ACTION_RE =
	/^(task|proj|app|part|plan|scm|apo|agent|computer|srem|sjob|vreq|go):[^\r\n]+$/;
export const foldSearchText = (s: string): string =>
	String(s)
		.toLowerCase()
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '');
const copyFields = (
	t: SearchResultItem,
	s: SearchResultItem,
	keys: readonly ('project' | 'route' | 'updatedAt' | 'subtitle' | 'snippet' | 'status')[]
) => {
	for (const k of keys) if (optString(s[k])) t[k] = optString(s[k]);
};
/** Vault entries expose name and safe metadata only; never secret values, URLs, or notes. */
export function sanitizeSearchResultItem(item: SearchResultItem): SearchResultItem {
	const base: SearchResultItem = {
		id: String(item.id),
		kind: item.kind,
		title: String(item.title ?? '').trim()
	};
	copyFields(base, item, ['project', 'route', 'updatedAt']);
	if (item.action && SAFE_ACTION_RE.test(item.action)) base.action = item.action;
	if (typeof item.score === 'number' && Number.isFinite(item.score)) base.score = item.score;
	if (item.kind !== 'vault') copyFields(base, item, ['subtitle', 'snippet', 'status']);
	return base;
}

export function scoreSearchMatch(item: SearchResultItem, query: string): number {
	const norm = foldSearchText(query.trim());
	if (!norm) return 1;
	const title = foldSearchText(item.title);
	const tokens = norm.split(/\s+/).filter(Boolean);
	const hay =
		item.kind === 'vault'
			? title
			: foldSearchText(
					[title, item.subtitle, item.project, item.snippet].filter(Boolean).join(' ')
				);
	if (!tokens.every((token) => hay.includes(token))) return 0;
	const boost = item.kind === 'tasks' ? 20 : 0;
	if (title === norm) return 100 + boost;
	if (title.startsWith(norm)) return 80 + boost;
	if (title.includes(norm)) return 60 + boost;
	return (tokens.every((token) => title.includes(token)) ? 40 : 20) + boost;
}

function compareRankedItems(a: SearchResultItem, b: SearchResultItem): number {
	const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
	if (scoreDiff !== 0) return scoreDiff;
	const timeDiff = (Date.parse(b.updatedAt ?? '') || 0) - (Date.parse(a.updatedAt ?? '') || 0);
	return timeDiff !== 0 ? timeDiff : a.title.localeCompare(b.title);
}

function rankItem(
	raw: SearchResultItem,
	query: string,
	kindFilter: SearchKindFilter
): SearchResultItem | null {
	if (!isSearchKind(raw.kind) || (kindFilter !== 'all' && raw.kind !== kindFilter)) return null;
	const item = sanitizeSearchResultItem(raw);
	const computed = scoreSearchMatch(item, query);
	if (query.trim() && computed === 0) return null;
	return { ...item, score: Math.max(computed, item.score ?? 0) };
}

/** Group sanitized hits by kind, putting the best match first inside each group. */
export function groupAndRankResults(
	items: readonly SearchResultItem[],
	query: string,
	kindFilter: SearchKindFilter = 'all',
	limitPerKind = 20
): SearchResultGroup[] {
	const buckets = new Map<SearchKind, SearchResultItem[]>();
	for (const raw of items) {
		const ranked = rankItem(raw, query, kindFilter);
		if (ranked) buckets.set(ranked.kind, [...(buckets.get(ranked.kind) ?? []), ranked]);
	}
	return SEARCH_KINDS.flatMap((kind) => {
		const list = buckets.get(kind);
		if (!list?.length) return [];
		list.sort(compareRankedItems);
		return [{ kind, label: SEARCH_KIND_LABELS[kind], items: list.slice(0, limitPerKind) }];
	}).sort((a, b) => (b.items[0]?.score ?? 0) - (a.items[0]?.score ?? 0));
}

export const toResultsByKind = (
	groups: readonly SearchResultGroup[]
): Partial<Record<SearchKind, SearchResultItem[]>> =>
	Object.fromEntries(groups.map((group) => [group.kind, group.items]));

const SAFE_OPENED_ROUTE = /^\/(?![/\\])[^\r\n\\]*$/;
/** Returns true only for safe relative internal Hub routes (no scheme, protocol-relative, or backslash). */
export const isSafeSearchRoute = (route?: string): route is string =>
	Boolean(route && SAFE_OPENED_ROUTE.test(route.trim()) && !route.includes('://'));
const safeAction = (raw?: string): string | undefined => {
	const v = raw?.trim();
	return v && SAFE_ACTION_RE.test(v) ? v : undefined;
};
const optMeta = (v: Record<string, unknown>) => {
	const project = optString(v.project);
	const route = optString(v.route)?.trim();
	const action = safeAction(optString(v.action));
	return {
		...(project ? { project } : {}),
		...(isSafeSearchRoute(route) ? { route } : {}),
		...(action ? { action } : {})
	};
};
function normalizeOpenedItem(raw: unknown): SearchOpenedItem | null {
	if (!raw || typeof raw !== 'object') return null;
	const v = raw as Record<string, unknown>;
	const id = trimField(v, 'id');
	const title = trimField(v, 'title');
	if (!isSearchKind(v.kind) || !id || !title) return null;
	return { id, kind: v.kind, title, openedAt: optString(v.openedAt) ?? '', ...optMeta(v) };
}

export function loadOpenedLast(
	storage?: SearchStorage | null,
	accountId?: string | null
): SearchOpenedItem[] {
	const key = openedLastStorageKey(accountId);
	if (!key) return [];
	try {
		const raw = JSON.parse(storage?.getItem(key) ?? 'null');
		if (!Array.isArray(raw)) return [];
		return raw
			.map(normalizeOpenedItem)
			.filter((e): e is SearchOpenedItem => e !== null)
			.slice(0, 5);
	} catch {
		return [];
	}
}
export function recordOpenedItem(
	item: SearchResultItem | SearchOpenedItem,
	current: readonly SearchOpenedItem[],
	storage?: SearchStorage | null,
	opts: { nowIso?: string; accountId?: string | null } = {}
): SearchOpenedItem[] {
	const safe = normalizeOpenedItem({ ...item, openedAt: opts.nowIso ?? new Date().toISOString() });
	if (!safe) return [...current];
	const next = [
		safe,
		...current.filter((e) => `${e.kind}:${e.id}` !== `${safe.kind}:${safe.id}`)
	].slice(0, 5);
	const key = openedLastStorageKey(opts.accountId);
	try {
		if (key) storage?.setItem(key, JSON.stringify(next));
	} catch {
		/* ignore */
	}
	return next;
}

const OFFLINE_FLAGS = { offlineFallback: true, indexBehind: false, catchUpScheduled: false };
const flattenRemote = (r: SearchRemoteResponse): SearchResultItem[] =>
	r.results ?? r.groups?.flatMap((g) => g.items) ?? [];
function buildState(
	input: Required<Pick<SearchQueryInput, 'text' | 'kind'>>,
	groups: SearchResultGroup[],
	openedLast: SearchOpenedItem[],
	flags: { offlineFallback: boolean; indexBehind: boolean; catchUpScheduled: boolean }
): SearchState {
	const noMatches = input.text.trim().length > 0 && groups.length === 0;
	let notice: string | null = flags.indexBehind ? SEARCH_INDEX_BEHIND_NOTICE : null;
	if (flags.offlineFallback)
		notice = groups.length ? SEARCH_OFFLINE_NOTICE : SEARCH_OFFLINE_EMPTY_NOTICE;
	else if (noMatches) notice = SEARCH_NO_MATCHES_NOTICE;
	let error: SearchState['error'] = null;
	if (flags.offlineFallback) error = 'SERVER_OFFLINE';
	else if (noMatches) error = 'NO_MATCHES';
	return {
		...input,
		groups,
		resultsByKind: toResultsByKind(groups),
		openedLast,
		...flags,
		suggestion: noMatches && !flags.offlineFallback ? SEARCH_NO_MATCHES_SUGGESTION : null,
		notice,
		error
	};
}

/** Creates the SearchFactory client controller backed by injected remote, cache, and storage. */
export function createSearchFactory(deps: SearchFactoryDeps = {}) {
	const now = deps.now ?? (() => Date.now());
	const accountId = deps.accountId ?? null;
	let openedLast = loadOpenedLast(deps.storage, accountId);
	const offline = (text: string, kind: SearchKindFilter, limit: number) =>
		buildState(
			{ text, kind },
			text.trim() ? groupAndRankResults(deps.cachedEntries?.() ?? [], text, kind, limit) : [],
			openedLast,
			OFFLINE_FLAGS
		);
	async function search(input: SearchQueryInput): Promise<SearchState> {
		const text = input.text ?? '';
		const kind: SearchKindFilter = isSearchKind(input.kind) ? input.kind : 'all';
		const limit = input.limitPerKind ?? deps.limitPerKind ?? 20;
		if (!deps.searchRemote) return offline(text, kind, limit);
		try {
			const res = await deps.searchRemote({ text, kind, limitPerKind: limit });
			const groups = groupAndRankResults(flattenRemote(res), text, kind, limit);
			return buildState({ text, kind }, groups, openedLast, {
				offlineFallback: false,
				indexBehind: Boolean(res.indexBehind),
				catchUpScheduled: Boolean(res.catchUpScheduled)
			});
		} catch {
			return offline(text, kind, limit);
		}
	}
	function openResult(item: SearchResultItem | SearchOpenedItem): SearchOpenedItem[] {
		openedLast = recordOpenedItem(item, openedLast, deps.storage, {
			nowIso: new Date(now()).toISOString(),
			accountId
		});
		return openedLast;
	}
	return { search, openResult, getOpenedLast: () => openedLast };
}
