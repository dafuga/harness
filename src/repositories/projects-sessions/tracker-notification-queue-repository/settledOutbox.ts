// @harness-uid u_e7x5dhawh4
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import type {
	OutboxRow,
	SettledOutbox,
	TrackerNotificationState
} from '../../../services/projects-sessions/tracker-notification-service/notificationState.types';
import { outboxTable } from './legacyQueueTables';
import type { StoredOutboxRow as Stored } from './settledOutbox.types';

/** Rows still to send or retry. Every other status is settled history. */
const openStatuses = `('pending', 'failed')`;
const columns = `key AS queue_key, ${outboxTable.columns.join(', ')}`;

/**
 * Unsettled rows and the rows of an outbox attempt in flight. Sent and dropped rows never come
 * back to the queue, so a long-running hub does not reload its whole history on every update.
 */
export function readOpenOutbox(
	database: SqliteDatabase,
	inFlight: TrackerNotificationState['inFlight']
): Map<string, OutboxRow> {
	const keys = inFlight?.kind === 'outbox' ? inFlight.keys : [];
	const rows = database
		.prepare(
			`SELECT ${columns} FROM webhook_outbox
			WHERE status IN ${openStatuses} OR key IN (SELECT value FROM json_each(?))
			ORDER BY rowid`
		)
		.all(JSON.stringify(keys)) as Stored[];
	return new Map(rows.map((row) => [row.queue_key, outboxTable.read(row)]));
}

/** Settled rows (sent or dropped), read by key or by item when a rule needs that history. */
export function settledOutbox(database: SqliteDatabase): SettledOutbox {
	const read = (rows: unknown[]) => (rows as Stored[]).map((row) => outboxTable.read(row));
	return {
		get: (key) =>
			read(
				database
					.prepare(
						`SELECT ${columns} FROM webhook_outbox WHERE key = ? AND status NOT IN ${openStatuses}`
					)
					.all(key)
			)[0],
		sentRows: (itemId, kinds, since = 0) =>
			read(
				database
					.prepare(
						`SELECT ${columns} FROM webhook_outbox WHERE status = 'sent' AND created_at >= ?
						AND kind IN (SELECT value FROM json_each(?)) AND (? IS NULL OR item_id = ?)
						ORDER BY rowid`
					)
					.all(since, JSON.stringify(kinds), itemId ?? null, itemId ?? null)
			),
		summary: () => {
			const rows = database
				.prepare(
					`SELECT status, count(*) AS count, max(sent_at) AS last_sent FROM webhook_outbox
					WHERE status NOT IN ${openStatuses} GROUP BY status`
				)
				.all() as { status: string; count: number; last_sent: number | null }[];
			return {
				counts: Object.fromEntries(rows.map(({ status, count }) => [status, count])),
				lastSent: Math.max(0, ...rows.map(({ last_sent }) => last_sent ?? 0))
			};
		}
	};
}
