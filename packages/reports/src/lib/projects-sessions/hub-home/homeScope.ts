import type { HomeArea, HomeAreaCounts, HomeAreaRow, HomeScope } from './homeScope.types';

/** The switch's parts, in the order they are drawn. */
export const homeScopes: readonly HomeScope[] = ['work', 'personal', 'both'];

export const homeAreaLabels: Record<HomeArea, string> = { work: 'Work', personal: 'Personal' };

/** @pure A stored or received choice. Anything else, and nothing at all, shows both. */
export function parseHomeScope(value: unknown): HomeScope {
	return homeScopes.find((scope) => scope === value) ?? 'both';
}

/** @pure A row's area. A row from an older publisher names none and is work. */
export function areaOf(row: HomeAreaRow): HomeArea {
	return row.area === 'personal' ? 'personal' : 'work';
}

/** @pure A reminder's area is its group. One without a group is personal. */
export function reminderArea(reminder: { group?: HomeArea }): HomeArea {
	return reminder.group === 'work' ? 'work' : 'personal';
}

/** @pure Whether the switch shows rows of this area. */
export function inHomeScope(scope: HomeScope, area: HomeArea): boolean {
	return scope === 'both' || scope === area;
}

/** @pure The rows the switch shows, in the order given. */
export function scopedRows<Row extends HomeAreaRow>(rows: Row[], scope: HomeScope): Row[] {
	return scope === 'both' ? rows : rows.filter((row) => areaOf(row) === scope);
}

/** @pure How many rows are work and how many personal, whatever the switch shows. */
export function areaCounts(rows: HomeAreaRow[]): HomeAreaCounts {
	const personal = rows.filter((row) => areaOf(row) === 'personal').length;
	return { work: rows.length - personal, personal };
}

/** @pure Rows carry a Work or Personal tag only where both kinds are listed together. */
export function showsAreaTags(scope: HomeScope): boolean {
	return scope === 'both';
}

/** @pure The tag one row carries: its area in Both, none where every row is the same kind. */
export function areaTag(scope: HomeScope, area: HomeArea): HomeArea | undefined {
	return showsAreaTags(scope) ? area : undefined;
}
