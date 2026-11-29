// @harness-uid u_c5mwmd6z6z
import { trackerItemFields } from '../../../adapters/projects-sessions/TrackerSchemaAdapter';
import type { SqliteDatabase, SqliteValue } from '../../../core/development-tooling/sqliteTypes';
import { trackerClockMilliseconds } from '../../../utils/projects-sessions/nextTrackerClock';
import type { TrackerOperation } from '../TrackerOperationRepository.types';

const itemFields = new Set<string>(trackerItemFields);
const appendNoteField = 'note+';

export function applyItemFields(database: SqliteDatabase, operation: TrackerOperation): void {
	const { item_id: item, hlc, fields } = operation;
	database.prepare('INSERT INTO items(id) VALUES (?) ON CONFLICT(id) DO NOTHING').run(item);
	const row = database.prepare('SELECT clocks FROM items WHERE id = ?').get(item) as {
		clocks: string;
	};
	const clocks = JSON.parse(row.clocks) as Record<string, string>;
	const columns: string[] = [];
	const values: SqliteValue[] = [];
	for (const [field, value] of Object.entries(fields)) {
		if (field === appendNoteField) {
			appendTrackerNote(database, operation, value);
			if (!clocks.notes_log || hlc > clocks.notes_log) clocks.notes_log = hlc;
		} else if (itemFields.has(field) && (!clocks[field] || hlc > clocks[field])) {
			clocks[field] = hlc;
			columns.push(`${field} = ?`);
			values.push(itemValue(value));
		}
	}
	columns.push('clocks = ?', 'updated_at = ?');
	database
		.prepare(`UPDATE items SET ${columns.join(', ')} WHERE id = ?`)
		.run(...values, JSON.stringify(clocks), itemUpdatedAt(clocks), item);
}

function appendTrackerNote(
	database: SqliteDatabase,
	operation: TrackerOperation,
	value: unknown
): void {
	database
		.prepare('INSERT OR IGNORE INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)')
		.run(operation.item_id, operation.hlc, String(operation.node), String(value));
}

function itemUpdatedAt(clocks: Readonly<Record<string, string>>): string {
	const latest = Object.values(clocks).sort().at(-1) ?? '';
	return new Date(trackerClockMilliseconds(latest)).toISOString();
}

function itemValue(value: unknown): SqliteValue {
	if (value == null) return null;
	if (typeof value === 'boolean') return value ? 1 : 0;
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint')
		return value;
	if (value instanceof Uint8Array) return value;
	throw new TypeError('Tracker item fields must be SQLite scalars');
}
