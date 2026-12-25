// @harness-uid u_3vc2pbfrwx
import { rememberOnDevice } from '@dafuga01/factory-runtime/modules/rememberOnDevice';
import type { HubArea, HubScope, HubScopeCounts, HubScopeStore } from './hubScope.types';

export const HUB_SCOPES: readonly HubScope[] = ['work', 'personal', 'both'];

/** Icon paths (24px grid) that pair with the Work and Personal words, never colour alone. */
export const HUB_AREA_ICON: Record<HubArea, string> = {
	work: 'M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18',
	personal: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0'
};

/** Anything that is not a known scope falls back to "both", the safe view of everything. */
export function parseHubScope(value: unknown): HubScope {
	return HUB_SCOPES.find((scope) => scope === value) ?? 'both';
}

/** Keeps only the items in the chosen area; "both" keeps every item in its original order. */
export function filterByScope<T>(
	items: readonly T[],
	scope: HubScope,
	getArea: (item: T) => HubArea
): T[] {
	if (scope === 'both') return [...items];
	return items.filter((item) => getArea(item) === scope);
}

/** The Work/Personal tag only helps when Work and Personal are mixed on one screen. */
export function showAreaTag(scope: HubScope): boolean {
	return scope === 'both';
}

export function splitAreaCounts<T>(
	items: readonly T[],
	getArea: (item: T) => HubArea
): HubScopeCounts {
	let work = 0;
	let personal = 0;
	for (const item of items) {
		if (getArea(item) === 'work') work += 1;
		else personal += 1;
	}
	return { total: items.length, work, personal, label: `${work} work · ${personal} personal` };
}

/** The area a hand-created item gets; in "both" the person must choose, so this returns null. */
export function defaultItemArea(scope: HubScope): HubArea | null {
	return scope === 'both' ? null : scope;
}

/** The count a tile or badge shows for a scope: its own area, or the sum in "both". */
export function scopedCount(split: { work: number; personal: number }, scope: HubScope): number {
	if (scope === 'work') return split.work;
	if (scope === 'personal') return split.personal;
	return split.work + split.personal;
}

export function hubScopeStorageKey(userId: string): string {
	return `harness.hub.scope.${userId}`;
}

const device = rememberOnDevice({ format: 'text' });

/** Reads the saved scope for one person. Blocked or missing storage means the safe "both" view. */
export function readStoredScope(store: HubScopeStore | null, userId: string): HubScope {
	return parseHubScope(device.read(() => store, hubScopeStorageKey(userId)));
}

/** Saves the scope for one person. The choice still applies for this visit if it is not stored. */
export function writeStoredScope(
	store: HubScopeStore | null,
	userId: string,
	scope: HubScope
): void {
	device.write(() => store, hubScopeStorageKey(userId), scope);
}
