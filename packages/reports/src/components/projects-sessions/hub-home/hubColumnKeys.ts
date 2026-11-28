// @harness-uid u_b4r3gsihrs
import type { ColumnDirection, ColumnKey } from './hubColumnKeys.types';

const COLUMN_KEYS: readonly string[] = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];

/** @pure True when the key moves between board columns. */
export function isColumnKey(key: string): key is ColumnKey {
	return COLUMN_KEYS.includes(key);
}

/** @pure The column a key press moves to, or null when the key does not move. */
export function columnKeyTarget<T extends string>(
	ids: readonly T[],
	current: T,
	key: string,
	dir: ColumnDirection = 'ltr'
): T | null {
	const index = ids.indexOf(current);
	if (!isColumnKey(key) || index < 0) return null;
	const count = ids.length;
	if (key === 'Home') return ids[0] ?? null;
	if (key === 'End') return ids[count - 1] ?? null;
	const step = (key === 'ArrowRight') === (dir === 'ltr') ? 1 : -1;
	return ids[(index + step + count) % count] ?? null;
}
