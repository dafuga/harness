import type { D1Binding, RecordDriver } from './recordEvents.types';
export function d1Driver(db: D1Binding): RecordDriver {
	return {
		engine: 'd1',
		async query(sql, values) {
			const stmt = db.prepare(sql);
			return (await (values.length ? stmt.bind(...values) : stmt).all()).results;
		},
		async migrate(ddl) {
			await db.batch(ddl.map((x) => db.prepare(x.sql)));
		}
	};
}
export function sqliteDriver(db: {
	query(sql: string): { all(...values: string[]): unknown[] };
	run(sql: string): unknown;
	transaction<T>(callback: () => T): () => T;
}): RecordDriver {
	return {
		engine: 'sqlite',
		async query(sql, args) {
			return db.query(sql).all(...args) as Record<string, unknown>[];
		},
		async migrate(ddl) {
			db.transaction(() => {
				for (const step of ddl) db.run(step.sql);
			})();
		}
	};
}
// Use one dedicated PostgreSQL connection for the entire migration.
export function postgresDriver(connection: {
	query(sql: string, values?: string[]): Promise<{ rows: Record<string, unknown>[] }>;
}): RecordDriver {
	return {
		engine: 'postgresql',
		async query(sql, values) {
			return (await connection.query(sql, values)).rows;
		},
		async migrate(ddl) {
			await connection.query('BEGIN');
			try {
				for (const step of ddl) await connection.query(step.sql);
				await connection.query('COMMIT');
			} catch (error) {
				await connection.query('ROLLBACK');
				throw error;
			}
		}
	};
}
