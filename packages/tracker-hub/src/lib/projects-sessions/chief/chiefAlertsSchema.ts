const chiefSchemaSql = `
CREATE TABLE IF NOT EXISTS chief_state(
	k TEXT PRIMARY KEY,
	v TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chief_outbox(
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	item_id TEXT,
	payload TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'pending',
	attempts INTEGER NOT NULL DEFAULT 0,
	next_at INTEGER NOT NULL,
	created_at INTEGER NOT NULL,
	sent_at INTEGER,
	last_error TEXT,
	fence_generation INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS chief_outbox_due ON chief_outbox(status, next_at);
CREATE TABLE IF NOT EXISTS chief_inbox(
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	item_id TEXT,
	payload TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	acked_at INTEGER,
	acked_by TEXT
);
CREATE TABLE IF NOT EXISTS chief_ack_keys(
	id TEXT PRIMARY KEY,
	own_key INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chief_inbox_created ON chief_inbox(created_at, id);
`;

/** Create Chief of Staff alert, digest, inbox, and per-job fence tables idempotently. */
export function ensureChiefSchema(storage: DurableObjectStorage): void {
	storage.transactionSync(() => {
		storage.sql.exec(chiefSchemaSql);
	});
}

export function readChiefMeta(sql: SqlStorage, key: string): string | undefined {
	const rows = sql.exec<{ v: string }>('SELECT v FROM chief_state WHERE k = ?', key).toArray();
	return rows[0]?.v;
}

export function writeChiefMeta(sql: SqlStorage, key: string, value: string): void {
	sql.exec(
		'INSERT INTO chief_state(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v',
		key,
		value
	);
}

export function deleteChiefMeta(sql: SqlStorage, key: string): void {
	sql.exec('DELETE FROM chief_state WHERE k = ?', key);
}
