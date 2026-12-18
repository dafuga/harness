import { openSqlite } from '../../../../src/adapters/development-tooling/openSqlite';
import type { SqliteDatabase } from '../../../../src/core/development-tooling/sqliteTypes';
import { ensurePendingStateTable } from '../../src/lib/projects-sessions/backup/backupFormat';
import { TrackerHubSqlStore } from '../../src/lib/projects-sessions/store/TrackerHubSqlStore';
import type { DisposableHubFixture } from './backupFixture.types';

export type { DisposableHubFixture };

/**
 * Create an empty disposable SQLite-backed DurableObjectStorage for offline backup/restore tests.
 */
export function createDisposableHubStorage(
	options: { node?: string; dbId?: string; now?: () => number } = {}
): DisposableHubFixture {
	const db = openSqlite(':memory:');
	const sql = wrapSqlStorage(db);
	let depth = 0;
	const storage = {
		sql,
		transactionSync<T>(closure: () => T): T {
			if (depth > 0) return closure();
			depth += 1;
			db.exec('BEGIN IMMEDIATE');
			try {
				const result = closure();
				db.exec('COMMIT');
				return result;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			} finally {
				depth -= 1;
			}
		}
	} as unknown as DurableObjectStorage;
	const store = new TrackerHubSqlStore(storage, options);
	ensurePendingStateTable(sql);
	return { storage, store, close: () => db.close() };
}

/** Seed synthetic hub journal ops, item notes, machines, runs, and pending state. */
export function seedSyntheticHubState(fixture: DisposableHubFixture, baseMs: number): void {
	const { store, storage } = fixture;
	store.applyOps([
		{
			op_id: 'synth:1',
			item_id: 'item-alpha',
			fields: { title: 'Synthetic alpha', status: 'open', priority: 'high' },
			hlc: '001765920000000-000001-synth-spoke',
			node: 'synth-spoke',
			actor: 'tester'
		},
		{
			op_id: 'synth:2',
			item_id: 'item-alpha',
			fields: { 'note+': 'First synthetic note on alpha' },
			hlc: '001765920000100-000002-synth-spoke',
			node: 'synth-spoke'
		},
		{
			op_id: 'synth:3',
			item_id: 'item-beta',
			fields: { title: 'Synthetic beta', status: 'in_progress' },
			hlc: '001765920000200-000003-synth-nuc',
			node: 'synth-nuc',
			actor: 'worker'
		}
	]);
	store.recordMachine({ node: 'synth-spoke', cpu: 0.25, memFreeMb: 4096 });
	store.importRuns('synth-spoke', [{ id: 'run-synth-1', itemId: 'item-alpha', state: 'running' }]);
	storage.sql.exec(
		'INSERT INTO pending_state(id, kind, payload, updated_at) VALUES (?, ?, ?, ?)',
		'pending-1',
		'outbox',
		JSON.stringify({ destination: 'chief', status: 'queued' }),
		baseMs
	);
}

function wrapSqlStorage(db: SqliteDatabase): SqlStorage {
	return {
		exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
			if (bindings.length === 0 && isMultiStatementDdl(query)) {
				db.exec(query);
				return cursor<T>([]);
			}
			const statement = db.prepare(query);
			const trimmed = query.trimStart().toUpperCase();
			if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA')) {
				const rows = statement.all(...(bindings as never[])) as T[];
				return cursor(rows);
			}
			statement.run(...(bindings as never[]));
			return cursor<T>([]);
		}
	} as unknown as SqlStorage;
}

function isMultiStatementDdl(query: string): boolean {
	return query.includes('CREATE TABLE') && query.includes(';');
}

function cursor<T>(rows: T[]) {
	return {
		toArray: () => rows,
		one: () => {
			if (rows.length !== 1) throw new Error(`expected 1 row, got ${rows.length}`);
			return rows[0];
		}
	};
}
