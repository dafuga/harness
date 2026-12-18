const trackerHubSchemaSql = `
CREATE TABLE IF NOT EXISTS start_peers(node TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, sample TEXT NOT NULL, received INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS job_owners(
 job TEXT PRIMARY KEY, owner TEXT NOT NULL, generation INTEGER NOT NULL,
 holder TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS job_renewals(
 job TEXT NOT NULL, generation INTEGER NOT NULL, operation TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(job,generation,operation)
);
CREATE INDEX IF NOT EXISTS job_renewal_expiry ON job_renewals(expires);
CREATE TABLE IF NOT EXISTS job_receipts(
 job TEXT NOT NULL, operation TEXT NOT NULL, result TEXT NOT NULL,
 PRIMARY KEY(job,operation)
);
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS ops(
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	op_id TEXT NOT NULL UNIQUE,
	item_id TEXT NOT NULL,
	fields TEXT NOT NULL,
	hlc TEXT NOT NULL,
	node TEXT NOT NULL,
	received_at INTEGER,
	actor TEXT
);
CREATE INDEX IF NOT EXISTS ops_node ON ops(node, seq);
CREATE INDEX IF NOT EXISTS ops_hlc ON ops(hlc);
CREATE TABLE IF NOT EXISTS items(
	id TEXT PRIMARY KEY,
	state TEXT NOT NULL DEFAULT '{}',
	clocks TEXT NOT NULL DEFAULT '{}',
	updated_at TEXT
);
CREATE TABLE IF NOT EXISTS item_notes(
	item_id TEXT NOT NULL,
	hlc TEXT NOT NULL,
	node TEXT,
	text TEXT NOT NULL,
	PRIMARY KEY(item_id, hlc)
);
CREATE TABLE IF NOT EXISTS revoked_keys(
	fingerprint TEXT PRIMARY KEY,
	revoked_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS machines(
	node TEXT PRIMARY KEY,
	sample TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS runs(
	id TEXT PRIMARY KEY,
	node TEXT NOT NULL,
	payload TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
`;

/** Create missing tables and return the hub's lasting database id. */
export function initializeTrackerHub(
	storage: DurableObjectStorage,
	configuredDbId: string | undefined,
	now: number
): string {
	return storage.transactionSync(() => {
		const { sql } = storage;
		sql.exec(trackerHubSchemaSql);
		const existing = sql
			.exec<{ v: string }>("SELECT v FROM meta WHERE k = 'db_id'")
			.toArray()[0]?.v;
		if (existing) return existing;
		const dbId = configuredDbId || crypto.randomUUID();
		sql.exec("INSERT INTO meta(k, v) VALUES ('db_id', ?)", dbId);
		sql.exec("INSERT OR IGNORE INTO meta(k, v) VALUES ('created_at', ?)", String(now));
		return dbId;
	});
}
