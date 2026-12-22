import type {
	TrackerHubImportOp,
	TrackerHubMetaEntry
} from '../../../models/projects-sessions/TrackerHub.types';
import type {
	TrackerBackupCadence,
	TrackerBackupCounts,
	TrackerBackupMachineRow,
	TrackerBackupPayload,
	TrackerBackupPendingEntry,
	TrackerBackupRunRow,
	TrackerBackupSnapshot
} from './backupTypes';
import type { RawOpRow } from './backupInternal.types';
import { verifyBackupSnapshot } from './BackupServerFactory.verify';

export { verifyBackupSnapshot };

/** Format a deterministic snapshot identifier for the given cadence and epoch ms. */
export function formatSnapshotId(cadence: TrackerBackupCadence, nowMs: number): string {
	const iso = new Date(nowMs).toISOString();
	if (cadence === 'daily') return `daily-${iso.slice(0, 10)}`;
	return `hourly-${iso.slice(0, 13).replace(':', '')}Z`;
}

/** Build the R2 object key for a snapshot under an optional isolation prefix. */
export function snapshotObjectKey(
	prefix: string,
	cadence: TrackerBackupCadence,
	snapshotId: string
): string {
	return `${normalizePrefix(prefix)}snapshots/${cadence}/${snapshotId}.json`;
}

/** Build the R2 object key for the latest verified backup pointer. */
export function pointerObjectKey(prefix: string, cadence: TrackerBackupCadence): string {
	return `${normalizePrefix(prefix)}pointers/latest-${cadence}.json`;
}

export function normalizePrefix(prefix: string): string {
	const trimmed = prefix.replace(/^\/+|\/+$/g, '');
	return trimmed ? `${trimmed}/` : '';
}

/** Compute a lowercase SHA-256 hex digest using Web Crypto (Workers + Bun + Node compatible). */
export async function sha256Hex(input: string): Promise<string> {
	const bytes = new TextEncoder().encode(input);
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Ensure the optional pending-state table exists for hub pending-effect tracking. */
export function ensurePendingStateTable(sql: SqlStorage): void {
	sql.exec(`
		CREATE TABLE IF NOT EXISTS pending_state(
			id TEXT PRIMARY KEY,
			kind TEXT NOT NULL,
			payload TEXT NOT NULL,
			updated_at INTEGER NOT NULL
		);
	`);
}

/** Export a consistent, checksummed snapshot from a hub Durable Object SQLite store. */
export async function exportHubSnapshot(
	storage: DurableObjectStorage,
	options: { cadence: TrackerBackupCadence; hub: string; nowMs: number; snapshotId?: string }
): Promise<TrackerBackupSnapshot> {
	const { dbId, maxSeq, counts, payload } = storage.transactionSync(() =>
		readConsistentHubData(storage.sql)
	);
	const snapshotId = options.snapshotId ?? formatSnapshotId(options.cadence, options.nowMs);
	const checksum = await sha256Hex(JSON.stringify(payload));
	return {
		version: 1,
		cadence: options.cadence,
		snapshotId,
		takenAt: new Date(options.nowMs).toISOString(),
		hub: options.hub,
		db_id: dbId,
		cursor: { maxSeq },
		counts,
		checksum,
		payload
	};
}

export function readConsistentHubData(sql: SqlStorage): {
	dbId: string;
	maxSeq: number;
	counts: TrackerBackupCounts;
	payload: TrackerBackupPayload;
} {
	ensurePendingStateTable(sql);
	const meta = sql
		.exec<{ k: string; v: string }>('SELECT k, v FROM meta ORDER BY k')
		.toArray()
		.map((r): TrackerHubMetaEntry => ({ k: r.k, v: r.v }));
	const dbId = meta.find((entry) => entry.k === 'db_id')?.v ?? '';
	const ops = readOps(sql);
	const aux = readAuxTables(sql);
	const items = Number(sql.exec<{ n: number }>('SELECT count(*) AS n FROM items').one().n);
	const item_notes = Number(
		sql.exec<{ n: number }>('SELECT count(*) AS n FROM item_notes').one().n
	);
	const maxSeq = ops.length > 0 ? ops[ops.length - 1].seq : 0;
	const counts: TrackerBackupCounts = {
		ops: ops.length,
		items,
		item_notes,
		meta: meta.length,
		machines: aux.machines.length,
		runs: aux.runs.length,
		pending: aux.pending.length
	};
	return { dbId, maxSeq, counts, payload: { meta, ops, ...aux } };
}

function readAuxTables(sql: SqlStorage): {
	machines: TrackerBackupMachineRow[];
	runs: TrackerBackupRunRow[];
	pending: TrackerBackupPendingEntry[];
} {
	const machines = sql
		.exec<{
			node: string;
			sample: string;
			updated_at: number;
		}>('SELECT node, sample, updated_at FROM machines ORDER BY node')
		.toArray()
		.map((r) => ({ node: r.node, sample: r.sample, updated_at: Number(r.updated_at) }));
	const runs = sql
		.exec<{
			id: string;
			node: string;
			payload: string;
			updated_at: number;
		}>('SELECT id, node, payload, updated_at FROM runs ORDER BY id')
		.toArray()
		.map((r) => ({ id: r.id, node: r.node, payload: r.payload, updated_at: Number(r.updated_at) }));
	const pending = sql
		.exec<{
			id: string;
			kind: string;
			payload: string;
			updated_at: number;
		}>('SELECT id, kind, payload, updated_at FROM pending_state ORDER BY id')
		.toArray()
		.map((r) => ({
			id: r.id,
			kind: r.kind,
			payload: r.payload,
			updated_at: Number(r.updated_at)
		}));
	return { machines, runs, pending };
}

function readOps(sql: SqlStorage): TrackerHubImportOp[] {
	return sql
		.exec<RawOpRow>(
			'SELECT seq, op_id, item_id, fields, hlc, node, received_at, actor FROM ops ORDER BY seq'
		)
		.toArray()
		.map((row) => ({
			seq: Number(row.seq),
			op_id: row.op_id,
			item_id: row.item_id,
			fields: JSON.parse(row.fields) as Record<string, unknown>,
			hlc: row.hlc,
			node: row.node,
			...(row.received_at != null ? { received_at: Number(row.received_at) } : {}),
			...(row.actor ? { actor: row.actor } : {})
		}));
}
