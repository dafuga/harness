// @harness-uid u_xba7ieg4je
import type {
	SqliteDatabase,
	SqliteStatement
} from '../../../core/development-tooling/sqliteTypes';
import { isPrivateTrackerReviewNote } from '../../../utils/projects-sessions/isTrackerBlockedOnDaniel';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { StoredTrackerNote } from './serializeTrackerItem.types';
import type {
	CachedTrackerNotes,
	TrackerNoteEntry,
	TrackerNoteReader
} from './trackerNoteCache.types';

const defaultMaxCachedItems = 256;
const stampSql = 'SELECT count(*) AS count, max(hlc) AS hlc FROM item_notes WHERE item_id = ?';
const rowsSql = 'SELECT hlc, node, text FROM item_notes WHERE item_id = ? ORDER BY hlc';

/** Map raw stored notes into public log entries, omitting private review records. */
export function mapTrackerNotes(rows: readonly StoredTrackerNote[]): TrackerNoteEntry[] {
	return rows
		.filter(({ text }) => !isPrivateTrackerReviewNote(text))
		.map(({ hlc, node, text }) => ({
			at: new Date(trackerClockMilliseconds(hlc)).toISOString(),
			node,
			text
		}));
}

/** Read note logs directly from a prepared statement without caching. */
export function uncachedNoteReader(statement: SqliteStatement): TrackerNoteReader {
	return { read: (itemId) => mapTrackerNotes(statement.all(itemId) as StoredTrackerNote[]) };
}

/** Cache filtered note logs per item, validating against the covering (item_id, hlc) key. */
export function createTrackerNoteCache(
	database: SqliteDatabase,
	maxEntries = defaultMaxCachedItems
): TrackerNoteReader {
	const cache = new Map<string, CachedTrackerNotes>();
	let stamp: SqliteStatement | undefined;
	let rows: SqliteStatement | undefined;
	return {
		read(itemId) {
			const current = (stamp ??= database.prepare(stampSql)).get(itemId) as
				| { count: number; hlc: string | null }
				| undefined;
			if (!current?.count) {
				cache.delete(itemId);
				return [];
			}
			const { count, hlc } = current;
			const hit = cache.get(itemId);
			if (hit?.count === count && hit.hlc === hlc) return hit.entries.slice();
			const entries = mapTrackerNotes(
				(rows ??= database.prepare(rowsSql)).all(itemId) as StoredTrackerNote[]
			);
			evictOldest(cache, itemId, maxEntries);
			cache.set(itemId, { count, hlc, entries });
			return entries.slice();
		}
	};
}

function evictOldest(cache: Map<string, CachedTrackerNotes>, key: string, maxEntries: number) {
	if (cache.size < maxEntries || cache.has(key)) return;
	const oldest = cache.keys().next().value;
	if (oldest !== undefined) cache.delete(oldest);
}
