import { mkdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { openSqlite } from '../../src/adapters/development-tooling/openSqlite';
import type { SqliteDatabase } from '../../src/core/development-tooling/sqliteTypes';
import { queryNumber, writeNdjsonChunk, writePrivateAtomic } from './bundleHelpers';
import type {
	ExportTrackerHubOptions,
	ExportTrackerHubResult,
	TrackerHubBundleChunk,
	TrackerHubBundleManifest
} from './exportBundle.types';

const DEFAULT_CHUNK_SIZE = 5000;

export const SPOKE_CURSOR_META_KEYS = new Set([
	'hub_db_id',
	'pull_cursor',
	'pushed_seq',
	'push_all',
	'peer_hub_db_id',
	'peer_pull_cursor',
	'peer_pushed_seq',
	'peer_push_all'
]);

export const OPTIONAL_HUB_TABLES = [
	'agents',
	'deliveries',
	'reminders',
	'tracker_area_claims',
	'tracker_landing_queue',
	'tracker_check_receipts',
	'outgoing_drafts',
	'recurring_state',
	'occurrences',
	'box_jobs',
	'item_watches',
	'item_watch_events'
] as const;

interface RawOpRow {
	seq: number;
	op_id: string;
	item_id: string;
	fields: string;
	hlc: string;
	node: string;
	received_at: number | null;
	actor?: string | null;
}

/** Export a Tracker SQLite database into a chunked, checksummed Durable Object import bundle. */
export function exportTrackerHubBundle(options: ExportTrackerHubOptions): ExportTrackerHubResult {
	const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
	if (!Number.isInteger(chunkSize) || chunkSize < 1) {
		throw new RangeError('chunkSize must be a positive integer');
	}
	const chunksDir = join(options.outputDir, 'chunks');
	mkdirSync(chunksDir, { recursive: true, mode: 0o700 });
	const db = openSqlite(options.sourceDbPath, true);
	try {
		return buildBundle(db, options, chunkSize, chunksDir);
	} finally {
		db.close();
	}
}

function buildBundle(
	db: SqliteDatabase,
	options: ExportTrackerHubOptions,
	chunkSize: number,
	chunksDir: string
): ExportTrackerHubResult {
	const existingTables = listTables(db);
	assertCoreTables(existingTables);

	const dbId = readRequiredMeta(db, 'db_id');
	const createdAt = Number(readRequiredMeta(db, 'created_at'));
	const maxSeq = queryNumber(db, 'SELECT coalesce(max(seq), 0) AS n FROM ops');
	const chunks: TrackerHubBundleChunk[] = [];
	const metaExport = exportMetaChunk(db, chunksDir, options.includeSpokeCursors === true);
	if (metaExport.chunk) chunks.push(metaExport.chunk);
	chunks.push(...exportOpsChunks(db, chunksDir, chunkSize));
	const optionalCounts = exportOptionalTables(db, existingTables, chunksDir, chunks);

	const manifest: TrackerHubBundleManifest = {
		format: 'harness-tracker-hub-bundle',
		version: 1,
		exportedAt: (options.now ?? (() => new Date()))().toISOString(),
		sourceDb: basename(options.sourceDbPath),
		dbId,
		createdAt,
		maxSeq,
		chunkSize,
		excludedMetaKeys: metaExport.excludedKeys,
		counts: {
			ops: queryNumber(db, 'SELECT count(*) AS n FROM ops'),
			items: queryNumber(db, 'SELECT count(*) AS n FROM items'),
			item_notes: queryNumber(db, 'SELECT count(*) AS n FROM item_notes'),
			meta: queryNumber(db, 'SELECT count(*) AS n FROM meta'),
			exportedMeta: metaExport.exportedCount,
			optionalTables: optionalCounts
		},
		chunks
	};

	const manifestPath = join(options.outputDir, 'manifest.json');
	writePrivateAtomic(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
	const totalBytes = chunks.reduce((sum, chunk) => sum + chunk.bytes, statSync(manifestPath).size);
	return { outputDir: options.outputDir, manifestPath, manifest, totalBytes };
}

function listTables(db: SqliteDatabase): Set<string> {
	const rows = db
		.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
		.all() as { name: string }[];
	return new Set(rows.map((row) => row.name));
}

function assertCoreTables(tables: ReadonlySet<string>): void {
	for (const required of ['ops', 'items', 'item_notes', 'meta']) {
		if (!tables.has(required)) {
			throw new TypeError(`Source database is missing required table: ${required}`);
		}
	}
}

function readRequiredMeta(db: SqliteDatabase, key: string): string {
	const row = db.prepare('SELECT v FROM meta WHERE k = ?').get(key) as { v: string } | undefined;
	if (!row?.v) throw new TypeError(`Source database is missing required meta key: ${key}`);
	return row.v;
}

function exportMetaChunk(db: SqliteDatabase, chunksDir: string, includeSpokeCursors: boolean) {
	const rows = db.prepare('SELECT k, v FROM meta ORDER BY k').all() as { k: string; v: string }[];
	const excludedKeys: string[] = [];
	const kept: { k: string; v: string }[] = [];
	for (const row of rows) {
		if (!includeSpokeCursors && SPOKE_CURSOR_META_KEYS.has(row.k)) excludedKeys.push(row.k);
		else kept.push(row);
	}
	if (kept.length === 0) return { chunk: undefined, exportedCount: 0, excludedKeys };
	const chunk = writeNdjsonChunk(
		join(chunksDir, 'meta.ndjson'),
		'chunks/meta.ndjson',
		'meta',
		kept
	);
	return { chunk, exportedCount: kept.length, excludedKeys };
}

function exportOpsChunks(
	db: SqliteDatabase,
	chunksDir: string,
	chunkSize: number
): TrackerHubBundleChunk[] {
	const hasActor = hasColumn(db, 'ops', 'actor');
	const selectSql = hasActor
		? 'SELECT seq, op_id, item_id, fields, hlc, node, received_at, actor FROM ops WHERE seq > ? ORDER BY seq LIMIT ?'
		: 'SELECT seq, op_id, item_id, fields, hlc, node, received_at FROM ops WHERE seq > ? ORDER BY seq LIMIT ?';
	const statement = db.prepare(selectSql);
	const chunks: TrackerHubBundleChunk[] = [];
	let cursor = 0;
	let index = 0;

	for (;;) {
		const rows = statement.all(cursor, chunkSize) as RawOpRow[];
		if (rows.length === 0) break;
		index += 1;
		const name = `ops-${String(index).padStart(4, '0')}.ndjson`;
		const chunk = writeNdjsonChunk(
			join(chunksDir, name),
			`chunks/${name}`,
			'ops',
			rows.map(normalizeOpRow)
		);
		chunk.firstSeq = rows[0].seq;
		chunk.lastSeq = rows[rows.length - 1].seq;
		chunks.push(chunk);
		cursor = rows[rows.length - 1].seq;
	}
	return chunks;
}

function normalizeOpRow(row: RawOpRow) {
	return {
		seq: row.seq,
		op_id: row.op_id,
		item_id: row.item_id,
		fields: JSON.parse(row.fields) as Record<string, unknown>,
		hlc: row.hlc,
		node: row.node,
		received_at: row.received_at,
		...(row.actor != null ? { actor: row.actor } : {})
	};
}

function hasColumn(db: SqliteDatabase, table: string, column: string): boolean {
	const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
	return cols.some((col) => col.name === column);
}

function exportOptionalTables(
	db: SqliteDatabase,
	existingTables: ReadonlySet<string>,
	chunksDir: string,
	chunks: TrackerHubBundleChunk[]
): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const table of OPTIONAL_HUB_TABLES) {
		if (!existingTables.has(table)) continue;
		const rows = db.prepare(`SELECT * FROM "${table}"`).all() as Record<string, unknown>[];
		counts[table] = rows.length;
		if (rows.length === 0) continue;
		const name = `table-${table}.ndjson`;
		chunks.push(writeNdjsonChunk(join(chunksDir, name), `chunks/${name}`, table, rows));
	}
	return counts;
}
