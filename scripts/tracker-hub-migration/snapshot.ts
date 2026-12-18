import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SqliteDatabase, SqliteValue } from '../../src/core/development-tooling/sqliteTypes';
import { runTransaction, splitNdjsonLines, writeNdjsonChunk } from './bundleHelpers';
import type { TrackerHubBundleChunk, TrackerHubBundleManifest } from './exportBundle.types';

interface Column {
	name: string;
	type: string;
}
type Row = Record<string, SqliteValue>;

function identifier(name: string): string {
	if (!/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(name) || /^sqlite_/i.test(name)) {
		throw new Error('Unsupported snapshot identifier');
	}
	return '"' + name + '"';
}

function columnDefinition(column: Column): string {
	if (!/^(TEXT|INTEGER|REAL|BLOB|NUMERIC|)$/i.test(column.type))
		throw new Error('Unsupported affinity');
	return identifier(column.name) + ' ' + column.type;
}

function encodeRow(row: Row) {
	for (const value of Object.values(row)) {
		if (
			typeof value === 'number' &&
			(!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
		) {
			throw new Error('Unsafe numeric snapshot value');
		}
		if (value instanceof Uint8Array)
			throw new Error('Binary snapshot values require a new bundle format');
	}
	return row;
}

/** Preserve authoritative column values independently of journal projection. */
export function exportSnapshot(
	db: SqliteDatabase,
	tables: ReadonlySet<string>,
	dir: string,
	chunks: TrackerHubBundleChunk[],
	limit: number
) {
	const counts: Record<string, number> = {};
	for (const table of tables) {
		if (table === 'meta' || table === 'ops') continue;
		const name = identifier(table);
		const columns = db
			.prepare('SELECT name,type FROM pragma_table_info(?) ORDER BY cid')
			.all(table) as Column[];
		columns.forEach(columnDefinition);
		const select = db.prepare('SELECT * FROM ' + name + ' ORDER BY rowid LIMIT ? OFFSET ?');
		let offset = 0;
		for (;;) {
			const rows = select.all(limit, offset) as Row[];
			if (!rows.length && offset) break;
			const file = 'snapshot-' + table + '-' + offset + '.ndjson';
			const header = { columns, offset };
			chunks.push(
				writeNdjsonChunk(join(dir, file), 'chunks/' + file, table, [header, ...rows.map(encodeRow)])
			);
			offset += rows.length;
			if (rows.length < limit) break;
		}
		counts[table] = offset;
	}
	return counts;
}

function restoreTable(
	db: SqliteDatabase,
	table: string,
	columns: Column[],
	rows: Row[],
	offset: number
) {
	const name = identifier(table);
	const definitions = columns.map(columnDefinition);
	db.exec('CREATE TABLE IF NOT EXISTS ' + name + ' (' + definitions.join(',') + ')');
	if (!offset) {
		const present = db.prepare('SELECT name FROM pragma_table_info(?)').all(table) as {
			name: string;
		}[];
		for (const column of columns) {
			if (!present.some((c) => c.name === column.name))
				db.exec('ALTER TABLE ' + name + ' ADD COLUMN ' + columnDefinition(column));
		}
	}
	const fields = columns.map((c) => identifier(c.name)).join(',');
	const read = db.prepare(
		'SELECT ' + fields + ' FROM ' + name + ' ORDER BY rowid LIMIT ? OFFSET ?'
	);
	const existing = read.all(rows.length, offset);
	if (!existing.length && rows.length) {
		const insert = db.prepare(
			'INSERT INTO ' + name + ' (' + fields + ') VALUES (' + columns.map(() => '?').join(',') + ')'
		);
		for (const row of rows) insert.run(...columns.map((c) => row[c.name]));
	}
	const actual = read.all(rows.length, offset);
	if (JSON.stringify(actual) !== JSON.stringify(rows))
		throw new Error('Column mismatch in ' + table + ' at ' + offset);
}

/** Replay only into a fresh target or an identical previous import. Never execute source DDL. */
export function restoreSnapshot(
	db: SqliteDatabase,
	root: string,
	manifest: TrackerHubBundleManifest
) {
	const counts: Record<string, number> = {};
	runTransaction(db, () => {
		for (const chunk of manifest.chunks) {
			if (!chunk.file.startsWith('chunks/snapshot-')) continue;
			const lines = splitNdjsonLines(readFileSync(join(root, chunk.file), 'utf8'));
			const { columns, offset } = JSON.parse(lines[0]) as { columns: Column[]; offset: number };
			if ((counts[chunk.table] ?? 0) !== offset) throw new Error('Snapshot offset mismatch');
			restoreTable(
				db,
				chunk.table,
				columns,
				lines.slice(1).map((line) => JSON.parse(line) as Row),
				offset
			);
			counts[chunk.table] = offset + lines.length - 1;
		}
		for (const [table, count] of Object.entries(manifest.counts.optionalTables)) {
			const actual = db.prepare('SELECT count(*) n FROM ' + identifier(table)).get() as {
				n: number;
			};
			if (counts[table] !== count || actual.n !== count)
				throw new Error('Snapshot count mismatch in ' + table);
		}
	});
}
