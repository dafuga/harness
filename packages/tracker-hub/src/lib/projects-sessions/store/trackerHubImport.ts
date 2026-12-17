import type {
	TrackerHubImportOp,
	TrackerHubImportStatus,
	TrackerHubMetaEntry
} from '../../../models/projects-sessions/TrackerHub.types';
import { applyItemProjection } from './applyItemProjection';

/** Upsert meta rows inside a single transaction and return the resulting db_id. */
export function importMetaRows(
	storage: DurableObjectStorage,
	sql: SqlStorage,
	rows: readonly TrackerHubMetaEntry[]
): { imported: number; dbId?: string } {
	return storage.transactionSync(() => {
		for (const row of rows) {
			sql.exec(
				'INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
				row.k,
				row.v
			);
		}
		const dbId = sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'db_id'").toArray()[0]?.v;
		return { imported: rows.length, dbId };
	});
}

/** Import journal operations preserving exact sequence numbers and projecting items/notes. */
export function importJournalOps(
	storage: DurableObjectStorage,
	sql: SqlStorage,
	operations: readonly TrackerHubImportOp[],
	now: number
): number {
	return storage.transactionSync(() => {
		let applied = 0;
		for (const op of operations) {
			const exists = sql.exec('SELECT 1 FROM ops WHERE op_id = ?', op.op_id).toArray().length;
			if (exists > 0) continue;
			const actor = op.actor && op.actor.trim() ? op.actor.trim() : null;
			sql.exec(
				`INSERT INTO ops(seq, op_id, item_id, fields, hlc, node, received_at, actor)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				op.seq,
				op.op_id,
				op.item_id,
				JSON.stringify(op.fields),
				op.hlc,
				String(op.node),
				op.received_at ?? now,
				actor
			);
			applyItemProjection(sql, op);
			applied++;
		}
		return applied;
	});
}

/** Read current Durable Object identity and table row counts for import verification. */
export function readImportStatus(sql: SqlStorage, fallbackDbId: string): TrackerHubImportStatus {
	const dbId =
		sql.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'db_id'").toArray()[0]?.v ?? fallbackDbId;
	const max = Number(sql.exec<{ n: number }>('SELECT coalesce(max(seq), 0) AS n FROM ops').one().n);
	const ops = Number(sql.exec<{ n: number }>('SELECT count(*) AS n FROM ops').one().n);
	const items = Number(sql.exec<{ n: number }>('SELECT count(*) AS n FROM items').one().n);
	const item_notes = Number(
		sql.exec<{ n: number }>('SELECT count(*) AS n FROM item_notes').one().n
	);
	const meta = Number(sql.exec<{ n: number }>('SELECT count(*) AS n FROM meta').one().n);
	return { ok: true, db_id: dbId, max, counts: { ops, items, item_notes, meta } };
}
