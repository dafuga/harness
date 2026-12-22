/** A single record is the atomic unit, including its revision and processed command IDs. */
export interface RecordDatabase {
	readonly engine: string;
	read<T>(id: string): { revision: number; payload: T } | null;
	create(id: string, payload: object): void;
	replace(id: string, expectedRevision: number, payload: object): boolean;
	close(): void;
}

// Drivers are injected so the same package works in a host with its own connection lifecycle.
export const table = 'spike_records';
export function sqliteRecords(
	store: {
		query<T>(sql: string, bindings: (string | number)[]): T[];
		insert(table: string, row: { id: string; revision: number; payload: object }): unknown;
		execute(sql: string, bindings: (string | number)[]): { changes: number | bigint };
	},
	close: () => void
): RecordDatabase {
	return {
		engine: 'sqlite',
		read<T>(id: string) {
			const row = store.query<{ revision: number; payload: string }>(
				'SELECT revision,payload FROM spike_records WHERE id=?',
				[id]
			)[0];
			return row ? { revision: row.revision, payload: JSON.parse(row.payload) as T } : null;
		},
		create(id, payload) {
			store.insert(table, { id, revision: 0, payload });
		},
		replace(id, expected, payload) {
			return (
				Number(
					store.execute(
						'UPDATE spike_records SET payload=?,revision=revision+1 WHERE id=? AND revision=?',
						[JSON.stringify(payload), id, expected]
					).changes
				) === 1
			);
		},
		close
	};
}

export function postgresRecords(
	sql: (statement: string, params?: Record<string, string>) => string
): RecordDatabase {
	sql(
		'CREATE TABLE IF NOT EXISTS spike_records(id text PRIMARY KEY, revision bigint NOT NULL, payload jsonb NOT NULL)'
	);
	return {
		engine: 'postgresql',
		read<T>(id: string) {
			const row = sql(
				"SELECT json_build_object('revision',revision,'payload',payload) FROM spike_records WHERE id=:'id'",
				{ id }
			);
			return row ? (JSON.parse(row) as { revision: number; payload: T }) : null;
		},
		create(id, payload) {
			sql("INSERT INTO spike_records(id,revision,payload) VALUES (:'id',0,:'payload'::jsonb)", {
				id,
				payload: JSON.stringify(payload)
			});
		},
		replace(id, expected, payload) {
			return (
				sql(
					"UPDATE spike_records SET payload=:'payload'::jsonb,revision=revision+1 WHERE id=:'id' AND revision=:'expected'::bigint RETURNING 1",
					{ payload: JSON.stringify(payload), id, expected: String(expected) }
				) === '1'
			);
		},
		close() {
			/* psql closes its connection after each statement. */
		}
	};
}
