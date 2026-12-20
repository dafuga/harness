import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test } from 'vitest';
import { TrackerSchemaAdapter } from '../../../src/adapters/projects-sessions/TrackerSchemaAdapter';
import { readTrackerProjectStatuses } from '../../../src/repositories/projects-sessions/tracker-item-read-repository/summarizeTrackerProjects';

let db: DatabaseSync;
afterEach(() => db?.close());

test('readTrackerProjectStatuses avoids full note sorting and skips >16 automated notes', () => {
	db = new DatabaseSync(':memory:');
	new TrackerSchemaAdapter(db, { now: () => 1000, databaseId: () => 'fixture' }).initialize();
	const queries: string[] = [];
	const wrapped = {
		get inTransaction() {
			return db.isTransaction;
		},
		get isTransaction() {
			return db.isTransaction;
		},
		exec: (sql: string) => db.exec(sql),
		close: () => db.close(),
		prepare: (sql: string) => {
			queries.push(sql);
			return db.prepare(sql);
		}
	};
	db.prepare(
		"INSERT INTO items(id, title, status, deleted, agent, clocks) VALUES ('p1', 'Item', 'open', 0, 'alpha', '{}'), ('p2', 'Item 2', 'open', 0, 'alpha', '{}')"
	).run();
	const note = db.prepare('INSERT INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)');
	const hlc = (n: number) => `${String(1_000_000 + n).padStart(15, '0')}-000000-n`;
	note.run('p1', hlc(1), 'n', 'Older human note');
	note.run('p2', hlc(10), 'n', 'Newer human note on sibling');
	for (let i = 2; i <= 20; i++) note.run('p1', hlc(i), 'n', `watchdog tick ${i}`);
	const projects = readTrackerProjectStatuses(
		wrapped,
		"deleted = 0 AND title IS NOT NULL AND status NOT IN ('done', 'ignored')",
		2_000_000
	);
	expect(projects[0]?.latest_note).toMatchObject({ id: 'p2', text: 'Newer human note on sibling' });
	const fullSort = queries.find((sql) =>
		/SELECT item_id, hlc, text FROM item_notes[\s\S]*item_id IN/i.test(sql)
	);
	expect(fullSort).toBeUndefined();
});
