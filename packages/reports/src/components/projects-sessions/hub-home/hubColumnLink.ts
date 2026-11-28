// @harness-uid u_lfix3hmbxx
import type { ColumnLink } from './hubColumnLink.types';

/** @pure The URL hash that opens the board on a column, and optionally a card. */
export function columnLink<T extends string>(
	ids: readonly T[],
	column: T,
	card?: string | null
): string {
	throw new Error(`columnLink is not built yet (${ids.length} ${column} ${card})`);
}

/** @pure The column and card a URL hash names, or null when it names no known column. */
export function readColumnLink<T extends string>(
	ids: readonly T[],
	hash: string
): ColumnLink<T> | null {
	throw new Error(`readColumnLink is not built yet (${ids.length} ${hash})`);
}
