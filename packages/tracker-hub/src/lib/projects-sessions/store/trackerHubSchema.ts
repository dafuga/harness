// Remember any Ember authorship and the most recent run for review checks.
// Keep only a reference so subsequent state changes are read from the original run.
function reviewProjection(source: 'NEW.' | '') {
	const field = (key: string) => `json_extract(${source}payload,'$.${key}')`;
	const newer = 'excluded.started IS NOT NULL AND (started IS NULL OR excluded.started > started)';
	return `INSERT INTO review_runs(item,latest,started,ember)
 SELECT ${field('item_id')},${source}id,${field('started_at')},
 coalesce(${field('model')}='muse-ember-1.1' AND ${field('started_at')} IS NOT NULL,0)
 ${source ? '' : 'FROM runs'} WHERE ${field('item_id')} IS NOT NULL
 ${source ? '' : 'AND rowid>? AND rowid<=?'}
 ON CONFLICT(item) DO UPDATE SET
 latest=CASE WHEN ${newer} THEN excluded.latest ELSE latest END,
 started=CASE WHEN ${newer} THEN excluded.started ELSE started END,
 ember=max(ember,excluded.ember)
 WHERE excluded.ember>ember OR (${newer});`;
}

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
CREATE TABLE IF NOT EXISTS review_runs(
 item TEXT PRIMARY KEY, latest TEXT NOT NULL, started, ember INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS review_backfill(
 singleton INTEGER PRIMARY KEY, cursor INTEGER NOT NULL, ceiling INTEGER NOT NULL
);
INSERT OR IGNORE INTO review_backfill VALUES(1,0,coalesce((SELECT max(rowid) FROM runs),0));
CREATE TABLE IF NOT EXISTS started_runs(
 item TEXT NOT NULL, token TEXT NOT NULL, PRIMARY KEY(item,token)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS start_backfill(
 singleton INTEGER PRIMARY KEY, cursor INTEGER NOT NULL, ceiling INTEGER NOT NULL
);
INSERT OR IGNORE INTO start_backfill VALUES(1,0,coalesce((SELECT max(rowid) FROM runs),0));
${['INSERT', 'UPDATE OF payload']
	.map(
		(event, index) => `
CREATE TRIGGER IF NOT EXISTS remember_review_${index} AFTER ${event} ON runs
BEGIN
 ${reviewProjection('NEW.')}
END;
CREATE TRIGGER IF NOT EXISTS remember_start_${index} AFTER ${event} ON runs
WHEN json_extract(NEW.payload,'$.auto_token') IS NOT NULL AND json_extract(NEW.payload,'$.item_id') IS NOT NULL
BEGIN
 INSERT INTO started_runs VALUES(json_extract(NEW.payload,'$.item_id'),json_extract(NEW.payload,'$.auto_token'))
 ON CONFLICT DO NOTHING;
END;`
	)
	.join('')}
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

// Each chunk commits independently. Never authorize against a partial history.
export function backfillStarts(storage: DurableObjectStorage): boolean {
	return storage.transactionSync(() => {
		const { sql } = storage;
		const { cursor, ceiling } = sql
			.exec<{ cursor: number; ceiling: number }>('SELECT cursor,ceiling FROM start_backfill')
			.one();
		if (cursor >= ceiling) return backfillReviews(sql);
		const end = Math.min(ceiling, cursor + 4096);
		sql.exec(
			`INSERT OR IGNORE INTO started_runs
    SELECT json_extract(payload,'$.item_id'),json_extract(payload,'$.auto_token')
    FROM runs WHERE rowid>? AND rowid<=?
    AND json_extract(payload,'$.auto_token') IS NOT NULL
    AND json_extract(payload,'$.item_id') IS NOT NULL`,
			cursor,
			end
		);
		sql.exec('UPDATE start_backfill SET cursor=?', end);
		if (end === ceiling || cursor % 409600 === 0)
			console.log('Tracker start backfill', end, ceiling, sql.databaseSize);
		return true;
	});
}

function backfillReviews(sql: SqlStorage) {
	const { cursor, ceiling } = sql
		.exec<{ cursor: number; ceiling: number }>('SELECT cursor,ceiling FROM review_backfill')
		.one();
	if (cursor >= ceiling) return false;
	const end = Math.min(cursor + 4096, ceiling);
	sql.exec(reviewProjection(''), cursor, end);
	sql.exec('UPDATE review_backfill SET cursor=?', end);
	if (end === ceiling || cursor % 409600 === 0)
		console.log('Tracker review backfill', end, ceiling, sql.databaseSize);
	return end < ceiling;
}
