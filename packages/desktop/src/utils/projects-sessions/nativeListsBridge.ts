// @harness-uid u_nlcl2brg7c
import type { HubListsSnapshot } from '$reports/lib/projects-sessions/hub-home/hubLists.types';

export { HUB_LISTS_PATH } from '$reports/lib/projects-sessions/hub-home/hubLists';

const CACHE_PREFIX = 'harness.hub-lists.native.v1';

/** localStorage key that holds the last loaded Lists snapshot for one owner. */
export function cacheKey(userId: string): string {
	return `${CACHE_PREFIX}:${userId}`;
}

/** Returns the cached snapshot for this owner, or null when none is stored or it is unusable. */
export function readCachedLists(storage: Storage | null, userId: string): HubListsSnapshot | null {
	if (!storage) return null;
	try {
		const raw = storage.getItem(cacheKey(userId));
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		return isSnapshot(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

/** Stores the snapshot for offline reads. A failing store leaves the cache as it was. */
export function writeCachedLists(
	storage: Storage | null,
	userId: string,
	snapshot: HubListsSnapshot
): void {
	if (!storage) return;
	try {
		storage.setItem(cacheKey(userId), JSON.stringify(snapshot));
	} catch {
		// Quota or privacy-mode failures are not fatal: the live snapshot is still shown.
	}
}

function isSnapshot(value: unknown): value is HubListsSnapshot {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Partial<HubListsSnapshot>;
	return Array.isArray(candidate.lists) && typeof candidate.revision === 'number';
}
