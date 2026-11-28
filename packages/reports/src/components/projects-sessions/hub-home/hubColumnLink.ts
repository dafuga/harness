// @harness-uid u_lfix3hmbxx
import type { ColumnLink } from './hubColumnLink.types';

/** @pure The URL hash that opens the board on a column, and optionally a card. */
export function columnLink<T extends string>(
	ids: readonly T[],
	column: T,
	card?: string | null
): string {
	if (!ids.includes(column)) throw new RangeError('Unknown board column');
	const base = `#board=${column}`;
	return card ? `${base}&card=${encodeURIComponent(card)}` : base;
}

/** @pure The column and card a URL hash names, or null when it names no known column. */
export function readColumnLink<T extends string>(
	ids: readonly T[],
	hash: string
): ColumnLink<T> | null {
	const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
	const column = ids.find((id) => id === params.get('board'));
	if (column === undefined) return null;
	return { column, card: params.get('card') || null };
}
