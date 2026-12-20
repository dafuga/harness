import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test } from 'vitest';
import { TrackerSchemaAdapter } from '../../../src/adapters/projects-sessions/TrackerSchemaAdapter';
import { trackerManualIntakeProjection } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';

const early = '000000000001000-000000-alpha';
const later = '000000000002000-000000-beta';
let database: DatabaseSync;

afterEach(() => database?.close());

test.each(['a new store', 'an older store'])(
	'reading manual intake flags in %s reads the maintained table without scanning ops',
	(store) => {
		database = new DatabaseSync(':memory:');
		const schema = new TrackerSchemaAdapter(database, {
			now: () => 2600,
			databaseId: () => 'fixture-db-id'
		});
		if (store === 'an older store') {
			database.exec(`
				CREATE TABLE items(id TEXT PRIMARY KEY, title TEXT, status TEXT, deleted INTEGER, schedule_off TEXT, clocks TEXT);
				CREATE TABLE ops(seq INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT UNIQUE, item_id TEXT, fields TEXT, hlc TEXT, node TEXT, received_at INTEGER, actor TEXT);
				CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT);
			`);
			database
				.prepare(
					"INSERT INTO items(id, title, status, deleted, schedule_off, clocks) VALUES ('m1', 'Manual', 'open', 0, '1', ?)"
				)
				.run(JSON.stringify({ created_at: 'op-gh-1' }));
			database
				.prepare(
					"INSERT INTO ops(op_id, item_id, fields, hlc, node, actor) VALUES ('op-gh-1', 'm1', ?, ?, 'fixture', 'github:123')"
				)
				.run(JSON.stringify({ schedule_off: 1 }), early);
		}
		schema.initialize();
		const query = `SELECT i.id, ${trackerManualIntakeProjection} FROM items i WHERE i.deleted = 0 AND i.title IS NOT NULL`;
		const steps = database
			.prepare('EXPLAIN QUERY PLAN ' + query)
			.all()
			.map(({ detail }) => String(detail));
		expect(steps.some((step) => step.includes('tracker_legacy_adapter_manual'))).toBe(true);
		expect(steps.some((step) => /\bops\b/u.test(step))).toBe(false);
		database
			.prepare(
				"INSERT INTO items(id, title, status, deleted, schedule_off, clocks) VALUES ('m2', 'Manual Str', 'open', 0, '1', ?), ('n1', 'Local', 'open', 0, '1', ?)"
			)
			.run(JSON.stringify({ created_at: 'op-gh-2' }), JSON.stringify({ created_at: 'op-local' }));
		database
			.prepare(
				"INSERT INTO ops(op_id, item_id, fields, hlc, node, actor) VALUES ('op-gh-2', 'm2', ?, ?, 'fixture', 'GitHub:456'), ('op-local', 'n1', ?, ?, 'fixture', 'daniel')"
			)
			.run(
				JSON.stringify({ schedule_off: '1' }),
				later,
				JSON.stringify({ schedule_off: 1 }),
				later
			);
		const rows = database.prepare(query + ' ORDER BY i.id').all();
		expect(rows).toContainEqual({ id: 'm2', legacy_adapter_manual: 1 });
		expect(rows).toContainEqual({ id: 'n1', legacy_adapter_manual: 0 });
		if (store === 'an older store')
			expect(rows).toContainEqual({ id: 'm1', legacy_adapter_manual: 1 });
	}
);
