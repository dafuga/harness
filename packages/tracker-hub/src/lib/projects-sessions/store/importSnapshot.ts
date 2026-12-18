import { initializeOutgoingDrafts } from '../reviews-drafts/OutgoingDraftStore';
import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import { sha256Hex } from '../reviews-drafts/outgoingDraftCodec';
import { draftHashes, projectRows } from './snapshotProjection';
import { readCaller } from '../protocol/hubGate';
import { readTrackerHubBody } from '../protocol/hubHttp';

interface Batch {
	table: string;
	offset: number;
	source: string;
	rows: Record<string, string | number | null>[];
	columns?: string[];
}
const encoder = new TextEncoder();

function valid(batch: Batch) {
	return (
		/^[a-zA-Z_]\w*$/.test(batch.table) &&
		typeof batch.source === 'string' &&
		batch.source.length > 0 &&
		Number.isSafeInteger(batch.offset) &&
		batch.offset >= 0 &&
		Array.isArray(batch.rows) &&
		batch.rows.every(
			(row) =>
				row &&
				typeof row === 'object' &&
				!Array.isArray(row) &&
				Object.values(row).every(
					(v) => v === null || typeof v === 'number' || typeof v === 'string'
				)
		)
	);
}

function read(sql: SqlStorage, b: Batch) {
	const pages = sql
		.exec<{
			data: ArrayBuffer;
		}>('SELECT data FROM native_snapshot WHERE tbl=? AND pos=? ORDER BY part', b.table, b.offset)
		.toArray();
	const decoder = new TextDecoder();
	return pages.map((p) => decoder.decode(p.data, { stream: true })).join('') + decoder.decode();
}

function persist(storage: DurableObjectStorage, b: Batch, hashes: string[]) {
	const sql = storage.sql;
	const raw = JSON.stringify(b);
	return storage.transactionSync(() => {
		sql.exec(
			'CREATE TABLE IF NOT EXISTS native_snapshot(tbl TEXT,pos INTEGER,part INTEGER,n INTEGER,data BLOB,PRIMARY KEY(tbl,pos,part))'
		);
		if (!sql.exec('SELECT 1 FROM native_snapshot LIMIT 1').toArray().length) {
			if (!emptyTarget(sql)) return null;
		}
		const existing = read(sql, b);
		if (existing) return existing === raw ? existing : null;
		const next = sql
			.exec<{
				n: number;
			}>('SELECT coalesce(max(pos+n),0) n FROM native_snapshot WHERE tbl=?', b.table)
			.one().n;
		if (next !== b.offset) return null;
		const bytes = encoder.encode(raw);
		for (let i = 0; i < bytes.length; i += 500000)
			sql.exec(
				'INSERT INTO native_snapshot VALUES(?,?,?,?,?)',
				b.table,
				b.offset,
				i,
				b.rows.length,
				bytes.slice(i, i + 500000).buffer
			);
		projectRows(sql, b.table, b.rows, { source: b.source, hashes });
		return read(sql, b);
	});
}

async function receipt(batch: Batch) {
	const names = batch.columns ?? Object.keys(batch.rows[0] ?? {});
	const entries = await Promise.all(
		names.map(async (name) => {
			const values = JSON.stringify(batch.rows.map((row) => row[name]));
			return [name, await sha256Hex(encoder.encode(values))];
		})
	);
	return Response.json({ count: batch.rows.length, columns: Object.fromEntries(entries) });
}

/** Require the verified import principal and return only hashes of persisted native columns. */
export async function importSnapshot(
	request: Request,
	state: DurableObjectState,
	store: TrackerHubStore
) {
	const caller = readCaller(request);
	if (caller?.verified !== 'admin' || store.isRevoked(caller.key))
		return new Response(null, { status: 401 });
	try {
		if (request.method === 'GET') return inventory(state.storage.sql);
		if (request.method !== 'POST') return new Response(null, { status: 405 });
		const b = JSON.parse(await readTrackerHubBody(request)) as Batch;
		if (!valid(b)) return new Response(null, { status: 400 });
		const hashes = await draftHashes(b.table, b.rows);
		if (store.isRevoked(caller.key)) return new Response(null, { status: 401 });
		const stored = persist(state.storage, b, hashes);
		if (!stored) return new Response(null, { status: 409 });
		refreshIdentity(store, b.table);
		return await receipt(JSON.parse(stored) as Batch);
	} catch {
		return new Response(null, { status: 400 });
	}
}

function inventory(sql: SqlStorage) {
	const tables = sql
		.exec<{
			tbl: string;
			n: number;
		}>('SELECT tbl,sum(n) n FROM native_snapshot WHERE part=0 GROUP BY tbl')
		.toArray();
	const counts: Record<string, number> = {};
	for (const table of ['runs', 'outgoing_drafts', 'machines']) {
		if (tables.some((t) => t.tbl === table))
			counts[table] = sql.exec<{ n: number }>('SELECT count(*) n FROM ' + table).one().n;
	}
	return Response.json({ tables: Object.fromEntries(tables.map((t) => [t.tbl, t.n])), counts });
}

function emptyTarget(sql: SqlStorage) {
	initializeOutgoingDrafts(sql);
	for (const table of ['items', 'ops', 'item_notes', 'machines', 'runs', 'outgoing_drafts']) {
		if (sql.exec('SELECT 1 FROM ' + table + ' LIMIT 1').toArray().length) return false;
	}
	return !sql.exec("SELECT 1 FROM meta WHERE k NOT IN ('db_id','created_at') LIMIT 1").toArray()
		.length;
}

function refreshIdentity(store: TrackerHubStore, table: string) {
	if (table === 'meta') store.importMeta([]);
}
