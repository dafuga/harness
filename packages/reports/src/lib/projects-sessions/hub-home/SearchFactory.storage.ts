import type { SearchOpenedItem, SearchResultItem, SearchStorage } from './SearchFactory.types';
import { isSearchKind, openedLastStorageKey } from './SearchFactory';

const trimField = (v: Record<string, unknown>, k: string) =>
	typeof v[k] === 'string' && (v[k] as string).trim() ? (v[k] as string).trim() : null;
const optString = (v: unknown) => (typeof v === 'string' ? v : undefined);
const isSafeSearchRoute = (route?: string) =>
	typeof route === 'string' && /^\/(?!\/)/.test(route) && !/[\\\r\n]/.test(route);
const safeAction = (action?: string) =>
	action && /^(?:part|scm|task|sjob|rem|plan|agent):/.test(action) ? action : undefined;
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
