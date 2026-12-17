import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';

const appendNoteField = 'note+';

/** Project an operation into the authoritative items and item_notes tables using HLC LWW. */
export function applyItemProjection(sql: SqlStorage, operation: TrackerHubOperation): void {
	const { item_id: itemId, hlc, fields } = operation;
	sql.exec('INSERT INTO items(id) VALUES (?) ON CONFLICT(id) DO NOTHING', itemId);
	const row = sql
		.exec<{ state: string; clocks: string }>('SELECT state, clocks FROM items WHERE id = ?', itemId)
		.one();
	const state = JSON.parse(row.state) as Record<string, unknown>;
	const clocks = JSON.parse(row.clocks) as Record<string, string>;

	for (const [field, value] of Object.entries(fields)) {
		if (field === appendNoteField) {
			sql.exec(
				'INSERT OR IGNORE INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)',
				itemId,
				hlc,
				String(operation.node),
				String(value)
			);
			if (!clocks.notes_log || hlc > clocks.notes_log) clocks.notes_log = hlc;
		} else if (!clocks[field] || hlc > clocks[field]) {
			clocks[field] = hlc;
			state[field] = value;
		}
	}

	sql.exec(
		'UPDATE items SET state = ?, clocks = ?, updated_at = ? WHERE id = ?',
		JSON.stringify(state),
		JSON.stringify(clocks),
		itemUpdatedAt(clocks),
		itemId
	);
}

function itemUpdatedAt(clocks: Readonly<Record<string, string>>): string {
	const latest = Object.values(clocks).sort().at(-1) ?? '';
	const prefix = /^(\d{15})-/.exec(latest)?.[1];
	const ms = prefix ? Number.parseInt(prefix, 10) : 0;
	return new Date(Number.isFinite(ms) ? ms : 0).toISOString();
}
