import { readChiefMeta, writeChiefMeta } from './chiefAlertsSchema';

const dayMs = 86_400_000;
const keepAcknowledgedMs = 90 * dayMs;
const expiredRows = 'acked_at IS NOT NULL AND acked_at < ?';

/**
 * Once a day, delete inbox rows acknowledged over 90 days ago with their key rows.
 * Unacknowledged rows are never deleted. Call inside the chief job's transaction.
 */
export function pruneChiefInbox(sql: SqlStorage, now: number): void {
	const prunedAt = Number(readChiefMeta(sql, 'inbox_pruned_at') ?? '0');
	if (now - prunedAt < dayMs) return;
	const cutoff = now - keepAcknowledgedMs;
	sql.exec(
		`DELETE FROM chief_ack_keys WHERE id IN (SELECT id FROM chief_inbox WHERE ${expiredRows})`,
		cutoff
	);
	sql.exec(`DELETE FROM chief_inbox WHERE ${expiredRows}`, cutoff);
	writeChiefMeta(sql, 'inbox_pruned_at', String(now));
}
