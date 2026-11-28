// @harness-uid u_b4r3gsihrs
import type { ColumnDirection, ColumnKey } from './hubColumnKeys.types';

/** @pure True when the key moves between board columns. */
export function isColumnKey(key: string): key is ColumnKey {
	throw new Error(`isColumnKey is not built yet (${key})`);
}

/** @pure The column a key press moves to, or null when the key does not move. */
export function columnKeyTarget<T extends string>(
	ids: readonly T[],
	current: T,
	key: string,
	dir: ColumnDirection = 'ltr'
): T | null {
	throw new Error(`columnKeyTarget is not built yet (${ids.length} ${current} ${key} ${dir})`);
}
