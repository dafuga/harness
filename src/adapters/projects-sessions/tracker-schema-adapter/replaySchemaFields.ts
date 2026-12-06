// @harness-uid u_tzqekyfiyf
import type { SqliteDatabase, SqliteValue } from '../../../core/development-tooling/sqliteTypes';
import type { TrackerReplayOperation } from '../TrackerSchemaAdapter.types';

export function replayAddedSchemaFields(
	database: SqliteDatabase,
	added: ReadonlySet<string>
): void {
	const operations = database
		.prepare('SELECT item_id, fields, hlc FROM ops ORDER BY hlc')
		.all() as TrackerReplayOperation[];
	for (const operation of operations) replayOperation(database, operation, added);
}

function replayOperation(
	database: SqliteDatabase,
	operation: TrackerReplayOperation,
	added: ReadonlySet<string>
): void {
	const changes = Object.entries(
		JSON.parse(operation.fields) as Record<string, SqliteValue | boolean>
	);
	const projected = changes.filter(([field]) => added.has(field));
	if (!projected.length) return;
	const row = database.prepare('SELECT clocks FROM items WHERE id = ?').get(operation.item_id) as
		| { clocks: string }
		| undefined;
	if (!row) return;
	const clocks = JSON.parse(row.clocks) as Record<string, string>;
	for (const [field, value] of projected) {
		if (clocks[field] && clocks[field] >= operation.hlc) continue;
		clocks[field] = operation.hlc;
		database
			.prepare(`UPDATE items SET ${field} = ?, clocks = ? WHERE id = ?`)
			.run(
				typeof value === 'boolean' || typeof value === 'number'
					? String(Number(value))
					: (value ?? null),
				JSON.stringify(clocks),
				operation.item_id
			);
	}
}
