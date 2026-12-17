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

export function importRemoteRuns(
	storage: DurableObjectStorage,
	node: string,
	runs: readonly unknown[],
	now: number
): void {
	storage.transactionSync(() => {
		for (const run of runs) {
			if (typeof run !== 'object' || run === null || Array.isArray(run)) continue;
			const record = run as Record<string, unknown>;
			const id = typeof record.id === 'string' && record.id ? record.id : crypto.randomUUID();
			storage.sql.exec(
				`INSERT INTO runs(id, node, payload, updated_at) VALUES (?, ?, ?, ?)
				 ON CONFLICT(id) DO UPDATE SET node = excluded.node, payload = excluded.payload, updated_at = excluded.updated_at`,
				id,
				node,
				JSON.stringify({ ...record, node }),
				now
			);
		}
	});
}

export function readRunHistoryFor(sql: SqlStorage, node: string): readonly unknown[] {
	const rows = sql
		.exec<{
			payload: string;
		}>('SELECT payload FROM runs WHERE node != ? ORDER BY updated_at DESC LIMIT 200', node)
		.toArray();
	return rows.map((row) => JSON.parse(row.payload) as unknown);
}
