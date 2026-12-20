import {
	groupAndRankResults,
	isSearchKind,
	sanitizeSearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory';
import type {
	SearchKindFilter,
	SearchResultItem
} from '$reports/lib/projects-sessions/hub-home/SearchFactory.types';
import type {
	SearchCallerSession,
	SearchIndexChange,
	SearchIndexEntry,
	SearchIndexSnapshot,
	SearchIndexStore,
	SearchServerDeps,
	SearchServerQuery,
	SearchServerResult
} from './SearchServerFactory.types';

export const SEARCH_MAX_QUERY_LENGTH = 200;
export const SEARCH_DEFAULT_LIMIT_PER_KIND = 20;
export const SEARCH_MAX_LIMIT_PER_KIND = 50;

const RESPONSE_HEADERS = {
	'Cache-Control': 'private, no-store',
	'X-Content-Type-Options': 'nosniff'
};

const denied = () =>
	Response.json({ error: 'not-found' }, { status: 404, headers: RESPONSE_HEADERS });
const entryKey = (kind: string, id: string): string => `${kind}:${id}`;
const strField = (raw: Record<string, unknown>, key: string): string | undefined =>
	typeof raw[key] === 'string' && raw[key] ? (raw[key] as string) : undefined;

function defaultCanOpen(caller: SearchCallerSession, entry: SearchIndexEntry): boolean {
	return !entry.ownerId || entry.ownerId === caller.actor.id;
}

function copyStrings(
	target: SearchIndexEntry,
	raw: Record<string, unknown>,
	keys: readonly (
		| 'project'
		| 'projectId'
		| 'ownerId'
		| 'route'
		| 'subtitle'
		| 'snippet'
		| 'status'
	)[]
): void {
	for (const key of keys) {
		const val = strField(raw, key);
		if (val) target[key] = val;
	}
}

/** Strict sanitizer for indexed entries: Vault entries keep name and safe metadata only. */
export function sanitizeIndexEntry(
	change: SearchIndexChange,
	nowIso: string
): SearchIndexEntry | null {
	const raw = change.entry;
	if (!raw || !isSearchKind(change.kind) || !change.id.trim()) return null;
	const titleSource = change.kind === 'vault' ? (raw.name ?? raw.title) : raw.title;
	const title = typeof titleSource === 'string' ? titleSource.trim() : '';
	if (!title) return null;
	const base: SearchIndexEntry = {
		id: change.id,
		kind: change.kind,
		title,
		updatedAt: strField(raw, 'updatedAt') ?? nowIso
	};
	copyStrings(base, raw, ['project', 'projectId', 'ownerId', 'route']);
	if (change.kind !== 'vault') copyStrings(base, raw, ['subtitle', 'snippet', 'status']);
	return base;
}

function applyIndexChange(
	map: Map<string, SearchIndexEntry>,
	change: SearchIndexChange,
	nowIso: string
): void {
	if (!isSearchKind(change.kind) || !change.id.trim()) return;
	const key = entryKey(change.kind, change.id);
	if (change.op === 'delete') {
		map.delete(key);
		return;
	}
	const sanitized = sanitizeIndexEntry(change, nowIso);
	if (sanitized) map.set(key, sanitized);
}

/** Background index updater applying upserts/deletes across all Hub search kinds. */
export async function updateSearchIndex(
	store: SearchIndexStore,
	changes: readonly SearchIndexChange[],
	options: { now?: number; version?: number } = {}
): Promise<SearchIndexSnapshot> {
	const nowIso = new Date(options.now ?? Date.now()).toISOString();
	const current = (await store.read()) ?? { version: 0, updatedAt: nowIso, entries: [] };
	const map = new Map(current.entries.map((entry) => [entryKey(entry.kind, entry.id), entry]));
	for (const change of changes) applyIndexChange(map, change, nowIso);
	const next: SearchIndexSnapshot = {
		version: options.version ?? current.version + 1,
		updatedAt: nowIso,
		entries: [...map.values()]
	};
	await store.write(next);
	return next;
}

async function resolveLatestVersion(deps: SearchServerDeps): Promise<number | null> {
	if (typeof deps.latestSourceVersion === 'number') return deps.latestSourceVersion;
	return typeof deps.latestSourceVersion === 'function' ? deps.latestSourceVersion() : null;
}

export async function isSearchOwner(
	request: Request,
	deps: Pick<SearchServerDeps, 'ownerId' | 'sessions'>
): Promise<SearchCallerSession | null> {
	if (!deps.ownerId || !deps.sessions) return null;
	const session = await deps.sessions.resolve(request);
	if (!session || session.actor.id !== deps.ownerId) return null;
	const allowed =
		session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects');
	return allowed ? session : null;
}

function clampLimit(raw?: number): number {
	if (!Number.isFinite(raw) || (raw ?? 0) < 1) return SEARCH_DEFAULT_LIMIT_PER_KIND;
	return Math.min(Math.floor(raw!), SEARCH_MAX_LIMIT_PER_KIND);
}

async function checkIndexBehind(
	currentVersion: number,
	deps: SearchServerDeps
): Promise<{ indexBehind: boolean; catchUpScheduled: boolean }> {
	const latest = await resolveLatestVersion(deps);
	const indexBehind = latest !== null && currentVersion < latest;
	if (!indexBehind || !deps.scheduleCatchUp) return { indexBehind, catchUpScheduled: false };
	await deps.scheduleCatchUp(currentVersion, latest);
	return { indexBehind, catchUpScheduled: true };
}

/** Query the index for results the caller may open; omits inaccessible hits silently. */
export async function querySearchIndex(
	query: SearchServerQuery,
	deps: SearchServerDeps
): Promise<SearchServerResult> {
	const text = query.text.slice(0, SEARCH_MAX_QUERY_LENGTH);
	const kind: SearchKindFilter = isSearchKind(query.kind) ? query.kind : 'all';
	const limit = clampLimit(query.limitPerKind);
	const snapshot = (await deps.index?.read()) ?? null;
	const freshness = await checkIndexBehind(snapshot?.version ?? 0, deps);
	const canOpen = deps.canOpen ?? defaultCanOpen;
	const permitted: SearchResultItem[] = (snapshot?.entries ?? [])
		.filter((entry) => canOpen(query.caller, entry))
		.map(sanitizeSearchResultItem);
	const groups = groupAndRankResults(permitted, text, kind, limit);
	const results = groups.flatMap((group) => group.items);
	return { groups, results, totalCount: results.length, ...freshness };
}

function parseQueryParams(
	url: URL
): { text: string; kind: SearchKindFilter; limitPerKind: number } | null {
	const rawKind = url.searchParams.get('kind');
	if (rawKind && rawKind !== 'all' && !isSearchKind(rawKind)) return null;
	const parsedLimit = Number.parseInt(url.searchParams.get('limit') ?? '', 10);
	return {
		text: url.searchParams.get('q') ?? url.searchParams.get('text') ?? '',
		kind: isSearchKind(rawKind) ? rawKind : 'all',
		limitPerKind: clampLimit(parsedLimit)
	};
}

/** Handles GET /api/search with owner-only auth checked before reading the index. */
export async function serveSearch(request: Request, deps: SearchServerDeps): Promise<Response> {
	const url = new URL(request.url);
	if (request.method !== 'GET' || url.pathname !== '/api/search' || !deps.ownerId) return denied();
	try {
		const caller = await isSearchOwner(request, deps);
		if (!caller) return denied();
		const params = parseQueryParams(url);
		if (!params) {
			return Response.json({ error: 'invalid-kind' }, { status: 400, headers: RESPONSE_HEADERS });
		}
		const result = await querySearchIndex({ ...params, caller }, deps);
		return Response.json(result, { headers: RESPONSE_HEADERS });
	} catch {
		return Response.json({ error: 'unavailable' }, { status: 503, headers: RESPONSE_HEADERS });
	}
}

/** Creates an in-memory SearchIndexStore suitable for tests and mock mode (zero network/IO). */
export function createMemorySearchIndexStore(
	initial?: SearchIndexSnapshot | null
): SearchIndexStore {
	let snapshot: SearchIndexSnapshot | null = initial
		? { ...initial, entries: [...initial.entries] }
		: null;
	return {
		async read() {
			return snapshot ? { ...snapshot, entries: [...snapshot.entries] } : null;
		},
		async write(next) {
			snapshot = { ...next, entries: [...next.entries] };
		}
	};
}
