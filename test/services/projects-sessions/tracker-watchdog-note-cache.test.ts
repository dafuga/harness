import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import type { SqliteDatabase } from '../../../src/core/development-tooling/sqliteTypes';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

vi.mock(
	'../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort',
	() => ({
		trackerWatchdogPort: () => ({
			scan: async () => [],
			nudge: async () => false,
			send: async () => false
		}),
		trackerWatchdogWindows: async () => []
	})
);

import { trackerHostWatchdog } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';

let db: DatabaseSync;
afterEach(() => db?.close());

test('watchdog caches unchanged item notes_log and invalidates on append or out-of-order insert', async () => {
	db = new DatabaseSync(':memory:');
	let noteLoads = 0;
	const wrapped: SqliteDatabase = {
		get inTransaction() {
			return db.isTransaction;
		},
		get isTransaction() {
			return db.isTransaction;
		},
		exec: (sql) => db.exec(sql),
		close: () => db.close(),
		prepare: (sql) => {
			const stmt = db.prepare(sql);
			if (/SELECT hlc, node, text FROM item_notes WHERE item_id = \?/i.test(sql)) {
				return {
					all: (...args) => {
						noteLoads++;
						return stmt.all(...args);
					},
					get: (...args) => stmt.get(...args),
					run: (...args) => stmt.run(...args)
				};
			}
			return stmt;
		}
	};
	const store = new TrackerPersistenceService(wrapped, 'daniel-primary-mbp');
	store.appendLocal({
		itemId: 'item1',
		fields: { title: 'Active', status: 'open', 'note+': 'first' }
	});
	const watchdog = trackerHostWatchdog(store, { transcriptRoots: [] }, { now: () => 2000 });
	const signal = new AbortController().signal;
	await watchdog.inspect(null, signal);
	expect(noteLoads).toBe(1);
	await watchdog.inspect(null, signal);
	await watchdog.inspect(null, signal);
	expect(noteLoads).toBe(1);
	store.appendLocal({ itemId: 'item1', fields: { 'note+': 'second' } });
	await watchdog.inspect(null, signal);
	expect(noteLoads).toBe(2);
	db.prepare('INSERT INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)').run(
		'item1',
		'000000000000001-000000-peer',
		'peer',
		'older-sync'
	);
	await watchdog.inspect(null, signal);
	expect(noteLoads).toBe(3);
});
