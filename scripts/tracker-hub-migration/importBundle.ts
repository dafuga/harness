import { restoreSnapshot } from './snapshot';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openSqlite } from '../../src/adapters/development-tooling/openSqlite';
import {
	TrackerSchemaAdapter,
	trackerItemFields
} from '../../src/adapters/projects-sessions/TrackerSchemaAdapter';
import type { SqliteDatabase, SqliteValue } from '../../src/core/development-tooling/sqliteTypes';
import { trackerClockMilliseconds } from '../../src/utils/projects-sessions/nextTrackerClock';
import { queryNumber, runTransaction, splitNdjsonLines, toSqliteScalar } from './bundleHelpers';
import type {
	ImportTrackerHubResult,
	ImportTrackerHubVerification,
	TrackerHubBundleChunk,
	TrackerHubBundleManifest
} from './exportBundle.types';

const ITEM_FIELDS = new Set<string>(trackerItemFields);

interface ExportedOpRecord {
	rawFields?: string;
	seq: number;
	op_id: string;
	item_id: string;
	fields: Record<string, unknown>;
	hlc: string;
	node: string;
	received_at: number | null;
	actor?: string | null;
}

/** Verify a bundle's manifest and every chunk file's SHA-256 checksum and line count. */
export function verifyTrackerHubBundle(bundleDir: string): TrackerHubBundleManifest {
	const root = resolve(bundleDir);
	const manifest = JSON.parse(
		readFileSync(join(root, 'manifest.json'), 'utf8')
	) as TrackerHubBundleManifest;
	if (manifest.format !== 'harness-tracker-hub-bundle' || manifest.version !== 1) {
		throw new TypeError('Unsupported Tracker hub bundle format');
	}
	for (const chunk of manifest.chunks) verifyChunkFile(root, chunk);
	return manifest;
}

/** Import a verified bundle into a SQLite database (matching DO SQLite storage) and verify counts. */
export function importTrackerHubBundle(
	bundleDir: string,
	targetDbPath: string
): ImportTrackerHubResult {
	const root = resolve(bundleDir);
	const manifest = verifyTrackerHubBundle(root);
	const db = openSqlite(targetDbPath, false);
	try {
		const schema = new TrackerSchemaAdapter(db, {
			databaseId: () => manifest.dbId,
			now: () => manifest.createdAt
		});
		schema.initialize();
		const { importedMeta, importedOps } = applyChunks(db, root, manifest);
		const verification = verifyImportedDatabase(db, manifest);
		return { targetDbPath, manifest, importedOps, importedMeta, verification };
	} finally {
		db.close();
	}
}

function verifyChunkFile(root: string, chunk: TrackerHubBundleChunk): void {
	const chunkPath = resolve(root, chunk.file);
	if (!chunkPath.startsWith(root + '/')) {
		throw new TypeError(`Chunk path escapes bundle directory: ${chunk.file}`);
	}
	const buffer = readFileSync(chunkPath);
	const digest = createHash('sha256').update(buffer).digest('hex');
	if (digest !== chunk.sha256) throw new TypeError(`Checksum mismatch for ${chunk.file}`);
	const lines = splitNdjsonLines(buffer.toString('utf8'));
	if (lines.length !== chunk.count) {
		throw new TypeError(
			`Line count mismatch for ${chunk.file}: expected ${chunk.count}, got ${lines.length}`
		);
	}
}

function applyChunks(db: SqliteDatabase, root: string, manifest: TrackerHubBundleManifest) {
	const snapshot = manifest.chunks.some((chunk) => chunk.file.startsWith('chunks/snapshot-'));
	if (snapshot) restoreSnapshot(db, root, manifest);
	let importedMeta = 0;
	let importedOps = 0;
	for (const chunk of manifest.chunks) {
		if (chunk.table !== 'meta' && chunk.table !== 'ops') continue;
		const lines = splitNdjsonLines(readFileSync(join(root, chunk.file), 'utf8'));
		if (chunk.table === 'meta') importedMeta += importMetaLines(db, lines);
		else if (chunk.table === 'ops') importedOps += importOpsLines(db, lines, snapshot);
	}
	return { importedMeta, importedOps };
}

function importMetaLines(db: SqliteDatabase, lines: readonly string[]): number {
	const stmt = db.prepare(
		'INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'
	);
	runTransaction(db, () => {
		for (const line of lines) {
			const row = JSON.parse(line) as { k: string; v: string };
			stmt.run(row.k, row.v);
		}
	});
	return lines.length;
}

function importOpsLines(db: SqliteDatabase, lines: readonly string[], snapshot: boolean): number {
	const insertOp = db.prepare(
		`INSERT OR IGNORE INTO ops(seq, op_id, item_id, fields, hlc, node, received_at, actor)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
	);
	let applied = 0;
	runTransaction(db, () => {
		for (const line of lines) {
			const op = JSON.parse(line) as ExportedOpRecord;
			const result = insertOp.run(
				op.seq,
				op.op_id,
				op.item_id,
				op.rawFields ?? JSON.stringify(op.fields),
				op.hlc,
				op.node,
				op.received_at ?? null,
				op.actor ?? null
			) as { changes?: number };
			if ((result?.changes ?? 1) > 0) {
				if (!snapshot) projectItemFields(db, op);
				applied += 1;
			}
		}
	});
	return applied;
}

function projectItemFields(db: SqliteDatabase, op: ExportedOpRecord): void {
	db.prepare('INSERT INTO items(id) VALUES (?) ON CONFLICT(id) DO NOTHING').run(op.item_id);
	const row = db.prepare('SELECT clocks FROM items WHERE id = ?').get(op.item_id) as {
		clocks: string;
	};
	const clocks = JSON.parse(row.clocks) as Record<string, string>;
	const columns: string[] = [];
	const values: SqliteValue[] = [];
	for (const [field, value] of Object.entries(op.fields)) {
		if (field === 'note+') {
			db.prepare(
				'INSERT OR IGNORE INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)'
			).run(op.item_id, op.hlc, op.node, String(value));
			if (!clocks.notes_log || op.hlc > clocks.notes_log) clocks.notes_log = op.hlc;
		} else if (ITEM_FIELDS.has(field) && (!clocks[field] || op.hlc > clocks[field])) {
			clocks[field] = op.hlc;
			columns.push(`${field} = ?`);
			values.push(toSqliteScalar(value));
		}
	}
	columns.push('clocks = ?', 'updated_at = ?');
	db.prepare(`UPDATE items SET ${columns.join(', ')} WHERE id = ?`).run(
		...values,
		JSON.stringify(clocks),
		itemUpdatedAt(clocks),
		op.item_id
	);
}

function verifyImportedDatabase(
	db: SqliteDatabase,
	manifest: TrackerHubBundleManifest
): ImportTrackerHubVerification {
	const dbIdRow = db.prepare("SELECT v FROM meta WHERE k = 'db_id'").get() as
		| { v: string }
		| undefined;
	const actual = {
		dbId: dbIdRow?.v ?? '',
		maxSeq: queryNumber(db, 'SELECT coalesce(max(seq), 0) AS n FROM ops'),
		ops: queryNumber(db, 'SELECT count(*) AS n FROM ops'),
		items: queryNumber(db, 'SELECT count(*) AS n FROM items'),
		item_notes: queryNumber(db, 'SELECT count(*) AS n FROM item_notes')
	};
	const expected = {
		dbId: manifest.dbId,
		maxSeq: manifest.maxSeq,
		ops: manifest.counts.ops,
		items: manifest.counts.items,
		item_notes: manifest.counts.item_notes
	};
	const dbIdMatch = actual.dbId === expected.dbId;
	const maxSeqMatch = actual.maxSeq === expected.maxSeq;
	const opsMatch = actual.ops === expected.ops;
	const itemsMatch = actual.items === expected.items;
	const itemNotesMatch = actual.item_notes === expected.item_notes;
	return {
		ok: dbIdMatch && maxSeqMatch && opsMatch && itemsMatch && itemNotesMatch,
		dbIdMatch,
		maxSeqMatch,
		opsMatch,
		itemsMatch,
		itemNotesMatch,
		expected,
		actual
	};
}

function itemUpdatedAt(clocks: Readonly<Record<string, string>>): string {
	const latest = Object.values(clocks).sort().at(-1) ?? '';
	return new Date(trackerClockMilliseconds(latest)).toISOString();
}
