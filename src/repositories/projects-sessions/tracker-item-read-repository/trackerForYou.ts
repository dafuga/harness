// @harness-uid u_xba7ieg4je
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type {
	TrackerInfoDigestItem,
	TrackerInfoMessage,
	TrackerUnreadInfoRow
} from './trackerForYou.types';

const trackerInfoTextSql = 'json_extract(fields, \'$."inform+"\')';
const trackerReadIdsSql = 'json_extract(fields, \'$."read+"\')';

export const trackerForYouJournalIndexes = `
	CREATE INDEX IF NOT EXISTS ops_for_you_messages ON ops(item_id, hlc)
	WHERE ${trackerInfoTextSql} IS NOT NULL;
	CREATE INDEX IF NOT EXISTS ops_for_you_reads ON ops(item_id, hlc)
	WHERE ${trackerReadIdsSql} IS NOT NULL;
`;

/** Acknowledge only the displayed messages, including across offline replica syncs. */
export function readTrackerUnreadInfo(database: SqliteDatabase, itemId?: string) {
	const scope = itemId ? 'AND item_id = ?' : '';
	const rows = database
		.prepare(
			`WITH acknowledged AS (
				SELECT DISTINCT item_id, message.value AS message_id
				FROM ops, json_each(${trackerReadIdsSql}) AS message
				WHERE ${trackerReadIdsSql} IS NOT NULL ${scope}
			)
			SELECT ops.item_id, ops.hlc, coalesce(actor, node) AS author, ${trackerInfoTextSql} AS text
			FROM ops
			WHERE ${trackerInfoTextSql} IS NOT NULL ${scope}
				AND NOT EXISTS (
					SELECT 1 FROM acknowledged WHERE acknowledged.item_id = ops.item_id AND message_id = ops.hlc
				)
			ORDER BY hlc`
		)
		.all(...(itemId ? [itemId, itemId] : [])) as TrackerUnreadInfoRow[];
	return groupInfo(rows);
}

export function readTrackerInfoHistory(database: SqliteDatabase, itemId: string) {
	const rows = database
		.prepare(
			`SELECT item_id, hlc, coalesce(actor, node) AS author, ${trackerInfoTextSql} AS text
		 FROM ops WHERE ${trackerInfoTextSql} IS NOT NULL AND item_id = ? ORDER BY hlc`
		)
		.all(itemId) as TrackerUnreadInfoRow[];
	return groupInfo(rows).get(itemId) ?? [];
}

function groupInfo(rows: TrackerUnreadInfoRow[]) {
	const byItem = new Map<string, TrackerInfoMessage[]>();
	for (const row of rows) {
		const item = byItem.get(row.item_id) ?? [];
		item.push({
			id: row.hlc,
			text: row.text,
			by: row.author,
			at: new Date(trackerClockMilliseconds(row.hlc)).toISOString()
		});
		byItem.set(row.item_id, item);
	}
	return byItem;
}

/** Finished items remain visible here until their messages are acknowledged. */
export function readForYouDigest(database: SqliteDatabase): TrackerInfoDigestItem[] {
	const unread = readTrackerUnreadInfo(database);
	if (!unread.size) return [];
	const items = database
		.prepare(
			'SELECT id, title FROM items WHERE deleted = 0 AND title IS NOT NULL AND id IN (SELECT value FROM json_each(?))'
		)
		.all(JSON.stringify([...unread.keys()])) as { id: string; title: string }[];
	return items
		.map((item) => ({ ...item, unread_info: unread.get(item.id)! }))
		.sort((a, b) => a.unread_info[0].id.localeCompare(b.unread_info[0].id));
}

export function formatForYouDigest(items: TrackerInfoDigestItem[]): string {
	const lines = items.flatMap(({ id, title, unread_info }) =>
		unread_info.map(
			({ by, at, text }) =>
				`  - [${id.slice(0, 6)}] ${title} · ${by} · ${at}\n    ${text.replaceAll('\n', '\n    ')}`
		)
	);
	return [`FOR YOU (${items.length})`, ...(lines.length ? lines : ['  (none)'])].join('\n');
}
