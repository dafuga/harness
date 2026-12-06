// @harness-uid u_dwjfzzxmmp
import type { SqliteDatabase, SqliteValue } from '../../core/development-tooling/sqliteTypes';
import type {
	NewTrackerWatch,
	TrackerWatch,
	TrackerWatchCriteria,
	TrackerWatchEvent,
	TrackerWatchEventRow,
	TrackerWatchFilter,
	TrackerWatchRow
} from './TrackerWatchRepository.types';

const watchSchema = `
	CREATE TABLE IF NOT EXISTS item_watches (
		id TEXT PRIMARY KEY NOT NULL,
		item_id TEXT NOT NULL,
		channel TEXT NOT NULL CHECK(channel IN ('gmail', 'messenger', 'github', 'slack', 'telegram')),
		account TEXT NOT NULL DEFAULT '',
		criteria TEXT NOT NULL,
		unblock_on_reply INTEGER NOT NULL DEFAULT 1,
		one_shot INTEGER NOT NULL DEFAULT 1,
		cursor TEXT,
		state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'triggered', 'paused', 'cancelled')),
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL,
		triggered_at INTEGER
	);
	CREATE INDEX IF NOT EXISTS item_watches_item ON item_watches(item_id, state);
	CREATE INDEX IF NOT EXISTS item_watches_channel_state ON item_watches(channel, state);
	CREATE TABLE IF NOT EXISTS item_watch_events (
		watch_id TEXT NOT NULL,
		external_event_id TEXT NOT NULL,
		sender TEXT NOT NULL,
		summary TEXT NOT NULL,
		received_at INTEGER NOT NULL,
		recorded_at INTEGER NOT NULL,
		PRIMARY KEY(watch_id, external_event_id)
	);
`;

const watchFields =
	'id, item_id, channel, account, criteria, unblock_on_reply, one_shot, cursor, state, created_at, updated_at, triggered_at';

/** Persists item-level inbound watches and deduplicated redacted event receipts. */
export class TrackerWatchRepository {
	constructor(private readonly database: SqliteDatabase) {}

	initialize(): void {
		this.database.exec(watchSchema);
	}

	create(watch: NewTrackerWatch): TrackerWatch {
		const row = this.database
			.prepare(
				`INSERT INTO item_watches (
					id, item_id, channel, account, criteria, unblock_on_reply, one_shot, state, created_at, updated_at
				) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?) RETURNING ${watchFields}`
			)
			.get(
				watch.id,
				watch.itemId,
				watch.channel,
				watch.account ?? '',
				JSON.stringify(watch.criteria),
				watch.unblockOnReply ? 1 : 0,
				watch.oneShot ? 1 : 0,
				watch.createdAt,
				watch.createdAt
			);
		return readWatch(row as TrackerWatchRow);
	}

	find(id: string): TrackerWatch | undefined {
		const row = this.database
			.prepare(`SELECT ${watchFields} FROM item_watches WHERE id = ?`)
			.get(id);
		return row ? readWatch(row as TrackerWatchRow) : undefined;
	}

	list(filter: TrackerWatchFilter = {}): TrackerWatch[] {
		const { where, values } = watchFilterSql(filter);
		const rows = this.database
			.prepare(`SELECT ${watchFields} FROM item_watches ${where} ORDER BY created_at DESC, id DESC`)
			.all(...values) as TrackerWatchRow[];
		return rows.map(readWatch);
	}

	cancel(id: string, updatedAt: number): TrackerWatch | undefined {
		const row = this.database
			.prepare(
				`UPDATE item_watches SET state = 'cancelled', updated_at = ?
				WHERE id = ? RETURNING ${watchFields}`
			)
			.get(updatedAt, id);
		return row ? readWatch(row as TrackerWatchRow) : undefined;
	}

	updateCursor(id: string, cursor: string, updatedAt: number): void {
		this.database
			.prepare('UPDATE item_watches SET cursor = ?, updated_at = ? WHERE id = ?')
			.run(cursor, updatedAt, id);
	}

	markTriggered(id: string, triggeredAt: number): TrackerWatch | undefined {
		const row = this.database
			.prepare(
				`UPDATE item_watches SET state = 'triggered', triggered_at = ?, updated_at = ?
				WHERE id = ? RETURNING ${watchFields}`
			)
			.get(triggeredAt, triggeredAt, id);
		return row ? readWatch(row as TrackerWatchRow) : undefined;
	}

	hasEvent(watchId: string, externalEventId: string): boolean {
		return Boolean(
			this.database
				.prepare(
					'SELECT 1 FROM item_watch_events WHERE watch_id = ? AND external_event_id = ? LIMIT 1'
				)
				.get(watchId, externalEventId)
		);
	}

	recordEvent(event: TrackerWatchEvent): boolean {
		const result = this.database
			.prepare(
				`INSERT OR IGNORE INTO item_watch_events (
					watch_id, external_event_id, sender, summary, received_at, recorded_at
				) VALUES (?, ?, ?, ?, ?, ?)`
			)
			.run(
				event.watchId,
				event.externalEventId,
				event.sender,
				event.summary,
				event.receivedAt,
				event.recordedAt
			);
		return result.changes > 0;
	}

	events(watchId: string, limit = 50): TrackerWatchEvent[] {
		const rows = this.database
			.prepare(
				`SELECT watch_id, external_event_id, sender, summary, received_at, recorded_at
				FROM item_watch_events WHERE watch_id = ? ORDER BY recorded_at DESC LIMIT ?`
			)
			.all(watchId, limit) as TrackerWatchEventRow[];
		return rows.map(readWatchEvent);
	}
}

function watchFilterSql(filter: TrackerWatchFilter): { where: string; values: SqliteValue[] } {
	const clauses: string[] = [];
	const values: SqliteValue[] = [];
	if (filter.itemId) {
		clauses.push('item_id = ?');
		values.push(filter.itemId);
	}
	if (filter.channel) {
		clauses.push('channel = ?');
		values.push(filter.channel);
	}
	if (filter.state) {
		clauses.push('state = ?');
		values.push(filter.state);
	}
	return { where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values };
}

function readWatch(row: TrackerWatchRow): TrackerWatch {
	return {
		id: row.id,
		itemId: row.item_id,
		channel: row.channel,
		account: row.account,
		criteria: JSON.parse(row.criteria) as TrackerWatchCriteria,
		unblockOnReply: row.unblock_on_reply === 1,
		oneShot: row.one_shot === 1,
		cursor: row.cursor,
		state: row.state,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		triggeredAt: row.triggered_at
	};
}

function readWatchEvent(row: TrackerWatchEventRow): TrackerWatchEvent {
	return {
		watchId: row.watch_id,
		externalEventId: row.external_event_id,
		sender: row.sender,
		summary: row.summary,
		receivedAt: row.received_at,
		recordedAt: row.recorded_at
	};
}
