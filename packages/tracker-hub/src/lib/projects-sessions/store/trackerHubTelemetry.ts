export function recordMachineSample(
	sql: SqlStorage,
	sample: Readonly<Record<string, unknown>> & { node: string },
	now: number
): void {
	sql.exec(
		`INSERT INTO machines(node, sample, updated_at) VALUES (?, ?, ?)
		 ON CONFLICT(node) DO UPDATE SET sample = excluded.sample, updated_at = excluded.updated_at`,
		sample.node,
		JSON.stringify(sample),
		now
	);
}

export function readLatestMachines(sql: SqlStorage): readonly unknown[] {
	const rows = sql.exec<{ sample: string }>('SELECT sample FROM machines ORDER BY node').toArray();
	return rows.map((row) => JSON.parse(row.sample) as unknown);
}

// Build the feed from incoming reports. Indexing the entire pre-fix UUID archive
// synchronously would itself block renewals. Keep those rows intact for rollback.
function ensureFeed(sql: SqlStorage) {
	sql.exec(`CREATE TABLE IF NOT EXISTS run_feed(
		id TEXT PRIMARY KEY, node TEXT NOT NULL, updated_at INTEGER NOT NULL);
		CREATE INDEX IF NOT EXISTS run_feed_time ON run_feed(updated_at DESC);`);
}

export function importRemoteRuns(
	storage: DurableObjectStorage,
	node: string,
	runs: readonly unknown[],
	now: number
): void {
	storage.transactionSync(() => {
		const { sql } = storage;
		ensureFeed(sql);
		for (const run of runs) {
			if (typeof run !== 'object' || run === null || Array.isArray(run)) continue;
			const record = run as Record<string, unknown>;
			const { id } = record;
			if (!Number.isSafeInteger(id) && !(typeof id === 'string' && id)) continue;
			const key = JSON.stringify([node, id]);
			const result = sql.exec(
				`INSERT INTO runs(id, node, payload, updated_at) VALUES (?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
				 WHERE runs.node = excluded.node AND runs.payload != excluded.payload`,
				key,
				node,
				JSON.stringify({ ...record, node }),
				now
			);
			if (result.rowsWritten)
				sql.exec(
					'INSERT OR REPLACE INTO run_feed(id,node,updated_at) VALUES(?,?,?)',
					key,
					node,
					now
				);
		}
	});
}

export function readRunHistoryFor(sql: SqlStorage, node: string): readonly unknown[] {
	ensureFeed(sql);
	const rows = sql
		.exec<{ payload: string }>(
			`SELECT payload FROM run_feed AS f INDEXED BY run_feed_time
			 CROSS JOIN runs AS r ON r.id = f.id
			 WHERE f.node != ? ORDER BY f.updated_at DESC, f.rowid ASC LIMIT 200`,
			node
		)
		.toArray();
	return rows.map((row) => JSON.parse(row.payload) as unknown);
}
