import type {
	FeedRow,
	PhoneReplicaSnapshot,
	PhoneTrackerRow,
	ProjectionRow,
	StoredSnapshotRow
} from './phoneReplica.types';
import { readVisiblePhoneItem } from './phoneReplicaProjection';

const schemaSql = `
	CREATE TABLE IF NOT EXISTS phone_tracker_rows (
		id TEXT PRIMARY KEY,
		json TEXT NOT NULL
	);
	CREATE TABLE IF NOT EXISTS phone_tracker_feed (
		seq INTEGER PRIMARY KEY AUTOINCREMENT,
		id TEXT NOT NULL,
		at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS phone_tracker_snapshots (
		scope TEXT PRIMARY KEY,
		id TEXT NOT NULL,
		started_at INTEGER NOT NULL,
		cursor TEXT NOT NULL,
		rows TEXT NOT NULL
	);
	CREATE TABLE IF NOT EXISTS phone_client_scopes (
		scope TEXT PRIMARY KEY,
		peer TEXT NOT NULL
	);
`;

const journalWindowMs = 7 * 86_400_000;
const snapshotLifetimeMs = 15 * 60_000;
const epochKey = 'phone_tracker_projection_v1';

/** Durable SQLite-backed feed and snapshot store for the Cloudflare phone replica. */
export class PhoneReplicaFeed {
	ensureSchema(sql: SqlStorage): string {
		sql.exec(schemaSql);
		const existing = sql
			.exec<{ v: string }>('SELECT v FROM meta WHERE k = ?', epochKey)
			.toArray()[0]?.v;
		if (existing) return existing;
		const epoch = crypto.randomUUID();
		sql.exec('INSERT INTO meta(k, v) VALUES (?, ?)', epochKey, epoch);
		return epoch;
	}

	claimScope(sql: SqlStorage, scope: string, peer: string): boolean {
		const existing = sql
			.exec<{ peer: string }>('SELECT peer FROM phone_client_scopes WHERE scope = ?', scope)
			.toArray()[0]?.peer;
		if (existing) return existing === peer;
		sql.exec('INSERT INTO phone_client_scopes(scope, peer) VALUES (?, ?)', scope, peer);
		return true;
	}

	current(sql: SqlStorage): ProjectionRow[] {
		return sql
			.exec<{ id: string; json: string }>('SELECT id, json FROM phone_tracker_rows ORDER BY id')
			.toArray();
	}

	applyProjectedRows(sql: SqlStorage, rows: readonly PhoneTrackerRow[], now: number): void {
		syncProjectedRows(sql, this.current(sql), rows, now);
		sql.exec(
			'DELETE FROM phone_tracker_feed WHERE seq <= cast(? AS INTEGER) - 20000 OR at < ?',
			this.head(sql),
			now - journalWindowMs
		);
	}

	head(sql: SqlStorage): string {
		const row = sql
			.exec<{ head: string }>(
				`SELECT coalesce(cast(seq AS TEXT), '0') AS head
				 FROM sqlite_sequence WHERE name = 'phone_tracker_feed'`
			)
			.toArray()[0];
		return row?.head ?? '0';
	}

	floor(sql: SqlStorage): bigint {
		const row = sql
			.exec<{
				first: string | null;
			}>('SELECT cast(min(seq) AS TEXT) AS first FROM phone_tracker_feed')
			.toArray()[0];
		return row?.first == null ? BigInt(this.head(sql)) : BigInt(row.first) - 1n;
	}

	after(sql: SqlStorage, sequence: string): FeedRow[] {
		return sql
			.exec<{ seq: string; id: string; json: string | null }>(
				`SELECT cast(feed.seq AS TEXT) AS seq, feed.id, rows.json
				 FROM phone_tracker_feed AS feed LEFT JOIN phone_tracker_rows AS rows ON rows.id = feed.id
				 WHERE feed.seq > cast(? AS INTEGER) ORDER BY feed.seq LIMIT 101`,
				sequence
			)
			.toArray();
	}

	saveSnapshot(sql: SqlStorage, scope: string, snapshot: PhoneReplicaSnapshot): void {
		sql.exec('DELETE FROM phone_tracker_snapshots WHERE scope = ?', scope);
		const oldest = sql
			.exec<{ scope: string }>('SELECT scope FROM phone_tracker_snapshots ORDER BY started_at ASC')
			.toArray();
		if (oldest.length >= 4 && oldest[0]) {
			sql.exec('DELETE FROM phone_tracker_snapshots WHERE scope = ?', oldest[0].scope);
		}
		sql.exec(
			`INSERT INTO phone_tracker_snapshots(scope, id, started_at, cursor, rows)
			 VALUES (?, ?, ?, ?, ?)`,
			scope,
			snapshot.id,
			snapshot.startedAt,
			snapshot.cursor,
			JSON.stringify(snapshot.rows)
		);
	}

	loadSnapshot(sql: SqlStorage, scope: string, now: number): PhoneReplicaSnapshot | undefined {
		sql.exec(
			'DELETE FROM phone_tracker_snapshots WHERE ? - started_at >= ?',
			now,
			snapshotLifetimeMs
		);
		const row = sql
			.exec<StoredSnapshotRow>(
				'SELECT scope, id, started_at, cursor, rows FROM phone_tracker_snapshots WHERE scope = ?',
				scope
			)
			.toArray()[0];
		if (!row) return undefined;
		const snapshot = decodeSnapshot(row);
		if (!snapshot.rows.some(({ id }) => !readVisiblePhoneItem(sql, id, now))) return snapshot;
		sql.exec('DELETE FROM phone_tracker_snapshots WHERE scope = ?', scope);
		return undefined;
	}
}

function decodeSnapshot(row: StoredSnapshotRow): PhoneReplicaSnapshot {
	return {
		id: row.id,
		startedAt: Number(row.started_at),
		cursor: row.cursor,
		rows: JSON.parse(row.rows) as ProjectionRow[]
	};
}

function syncProjectedRows(
	sql: SqlStorage,
	current: readonly ProjectionRow[],
	rows: readonly PhoneTrackerRow[],
	now: number
): void {
	const kept = new Map(current.map(({ id, json }) => [id, json]));
	const included = new Set(rows.map(({ id }) => id));
	for (const id of kept.keys()) {
		if (included.has(id)) continue;
		sql.exec('DELETE FROM phone_tracker_rows WHERE id = ?', id);
		sql.exec('INSERT INTO phone_tracker_feed(id, at) VALUES (?, ?)', id, now);
	}
	for (const row of rows) {
		const json = JSON.stringify(row);
		if (json === kept.get(row.id)) continue;
		sql.exec(
			`INSERT INTO phone_tracker_rows(id, json) VALUES (?, ?)
			 ON CONFLICT(id) DO UPDATE SET json = excluded.json`,
			row.id,
			json
		);
		sql.exec('INSERT INTO phone_tracker_feed(id, at) VALUES (?, ?)', row.id, now);
	}
}
