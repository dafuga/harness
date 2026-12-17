import type {
	ChiefAlertStatus,
	ChiefFenceState,
	ChiefInboxItem,
	InboxSqlRow
} from './chiefAlerts.types';
import { readChiefMeta } from './chiefAlertsSchema';

export function readChiefInbox(
	sql: SqlStorage,
	options: { since: number; limit: number; includeAcked: boolean }
): ChiefInboxItem[] {
	const where = options.includeAcked ? 'created_at >= ?' : 'acked_at IS NULL AND created_at >= ?';
	const rows = sql
		.exec<InboxSqlRow>(
			`SELECT id, kind, item_id, payload, created_at, acked_at, acked_by
			 FROM chief_inbox
			 WHERE ${where}
			 ORDER BY created_at, id
			 LIMIT ?`,
			options.since,
			options.limit
		)
		.toArray();
	return rows.map((row) => ({
		id: row.id,
		kind: row.kind as ChiefInboxItem['kind'],
		item_id: row.item_id,
		payload: JSON.parse(row.payload) as Record<string, unknown>,
		created_at: Number(row.created_at),
		acked_at: row.acked_at === null ? null : Number(row.acked_at),
		acked_by: row.acked_by
	}));
}

export function ackChiefInbox(
	storage: DurableObjectStorage,
	ids: readonly string[],
	peer: string,
	now: number
): number {
	return storage.transactionSync(() => {
		let updated = 0;
		for (const id of ids) {
			const pending = storage.sql
				.exec('SELECT 1 FROM chief_inbox WHERE id = ? AND acked_at IS NULL', id)
				.toArray().length;
			if (pending === 0) continue;
			storage.sql.exec(
				'UPDATE chief_inbox SET acked_at = ?, acked_by = ? WHERE id = ? AND acked_at IS NULL',
				now,
				peer,
				id
			);
			updated++;
		}
		return updated;
	});
}

export function readChiefStatus(sql: SqlStorage, fence: ChiefFenceState): ChiefAlertStatus {
	return {
		ok: true,
		job: 'chief',
		owner: fence.owner,
		generation: fence.generation,
		paused: Boolean(readChiefMeta(sql, 'paused_at')),
		last_op_seq: Number(readChiefMeta(sql, 'last_op_seq') ?? '0'),
		next_digest_at: Number(readChiefMeta(sql, 'next_digest_at') ?? '0'),
		digests_sent: Number(readChiefMeta(sql, 'digests_sent') ?? '0'),
		pending_outbox: countRows(
			sql,
			"SELECT count(*) AS n FROM chief_outbox WHERE status = 'pending'"
		),
		sent_outbox: countRows(sql, "SELECT count(*) AS n FROM chief_outbox WHERE status = 'sent'"),
		pending_inbox: countRows(sql, 'SELECT count(*) AS n FROM chief_inbox WHERE acked_at IS NULL')
	};
}

function countRows(sql: SqlStorage, query: string): number {
	return Number(sql.exec<{ n: number }>(query).one().n);
}
