import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerSchemaAdapter } from '../../../src/adapters/projects-sessions/TrackerSchemaAdapter';

let database: DatabaseSync;
let schema: TrackerSchemaAdapter;
const early = '000000000001000-000000-alpha';
const later = '000000000002000-000000-beta';

beforeEach(() => {
	database = new DatabaseSync(':memory:');
	schema = new TrackerSchemaAdapter(database, {
		now: () => 2600,
		databaseId: () => 'fixture-db-id'
	});
});

afterEach(() => database.close());

test('initialize creates compatible tables and keeps the database identity on repeat', () => {
	expect(schema.initialize()).toEqual({ createdAt: 2600, dbId: 'fixture-db-id' });
	const tables = database
		.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name")
		.all();
	expect(tables.map(({ name }) => name)).toEqual([
		'agents',
		'chat_sessions',
		'deliveries',
		'item_notes',
		'items',
		'meta',
		'ops',
		'reminders',
		'sqlite_sequence',
		'tracker_item_area_labels',
		'tracker_item_map_progress',
		'tracker_legacy_adapter_manual'
	]);
	expect(schema.initialize()).toEqual({ createdAt: 2600, dbId: 'fixture-db-id' });
	expectIndexedClockFloor();
});

test('initialize upgrades an older store and replays only newly supported item fields', () => {
	seedOlderStore();
	seedOp('a', early, JSON.stringify({ title: 'Already projected title', repo: '/first' }));
	seedOp('b', later, JSON.stringify({ repo: '/second', adapter_closed: true, schedule_never: 1 }));
	expect(schema.initialize()).toEqual({ createdAt: 800, dbId: 'legacy-db-id' });
	expect(
		database
			.prepare('SELECT title, repo, adapter_closed, schedule_never, clocks, updated_at FROM items')
			.get()
	).toEqual({
		title: 'Original row title',
		repo: '/second',
		adapter_closed: '1',
		schedule_never: '1',
		clocks: JSON.stringify({
			title: early,
			repo: later,
			adapter_closed: later,
			schedule_never: later
		}),
		updated_at: 'stored-original-timestamp'
	});
	expect(database.prepare('SELECT op_id, actor FROM ops ORDER BY seq').all()).toEqual([
		{ op_id: 'a', actor: null },
		{ op_id: 'b', actor: null }
	]);
	expect(database.prepare("SELECT v FROM meta WHERE k='pushed_seq'").get()).toEqual({ v: '1' });
	expectIndexedClockFloor();
});

test('initialize restores the previous schema if operation replay fails', () => {
	seedOlderStore();
	seedOp('broken', later, '{invalid fixture');
	expect(() => schema.initialize()).toThrow();
	const names = database
		.prepare('PRAGMA table_info(ops)')
		.all()
		.map(({ name }) => name);
	expect(names).not.toContain('actor');
	expect(database.prepare("SELECT v FROM meta WHERE k='db_id'").get()).toEqual({
		v: 'legacy-db-id'
	});
	expect(database.prepare('SELECT op_id, fields FROM ops').get()).toEqual({
		op_id: 'broken',
		fields: '{invalid fixture'
	});
});

test.each(['a new store', 'an older store'])(
	'reading claimed areas in %s reads the maintained table without scanning ops',
	(store) => {
		if (store === 'an older store') {
			seedOlderStore();
			seedOp(
				'grant-old',
				early,
				JSON.stringify({
					area_claim: { label: 'Area claim: src/a', node: 'n1', token: 't1', attempt: 1 }
				})
			);
			database.exec(`CREATE VIEW tracker_item_areas AS
				SELECT g.item_id AS area_item_id, json_extract(g.fields,'$.area_claim.label') AS area_claim
				FROM ops g WHERE json_type(g.fields,'$.area_claim')='object' AND NOT EXISTS (
					SELECT 1 FROM ops e WHERE e.item_id = g.item_id AND e.hlc > g.hlc
					AND json_type(e.fields,'$.area_claim') IS NOT NULL
				)`);
		}
		schema.initialize();
		const steps = database
			.prepare(
				`EXPLAIN QUERY PLAN SELECT i.id, area_claim FROM items i
				LEFT JOIN tracker_item_areas ON area_item_id = i.id
				WHERE deleted = 0 AND title IS NOT NULL AND i.status NOT IN ('done', 'ignored')
				ORDER BY (due IS NULL), due, created_at LIMIT 500`
			)
			.all()
			.map(({ detail }) => String(detail));
		expect(steps.some((step) => step.includes('tracker_item_area_labels'))).toBe(true);
		expect(steps.some((step) => /\bops\b/u.test(step))).toBe(false);
		if (store === 'an older store') {
			expect(
				database.prepare("SELECT area_claim FROM tracker_item_areas WHERE area_item_id='f'").get()
			).toEqual({ area_claim: 'Area claim: src/a' });
			seedOp('close-late', later, JSON.stringify({ status: 'done' }));
			seedOp(
				'stale-grant',
				'000000000001500-000000-gamma',
				JSON.stringify({ area_claim: { label: 'Stale', node: 'n1', token: 't2', attempt: 1 } })
			);
			expect(
				database.prepare("SELECT area_claim FROM tracker_item_areas WHERE area_item_id='f'").get()
			).toBeUndefined();
		}
	}
);

test('sync metadata preserves independent cursors across initialization', () => {
	schema.initialize();
	expect(schema.getMeta('pushed_seq')).toBeNull();
	schema.setMeta('pushed_seq', 14);
	schema.setMeta('peer_pushed_seq', '7');
	schema.setMeta('pushed_seq', 17);
	expect(schema.initialize()).toEqual({ createdAt: 2600, dbId: 'fixture-db-id' });
	expect(schema.getMeta('pushed_seq')).toBe('17');
	expect(schema.getMeta('peer_pushed_seq')).toBe('7');
});

function expectIndexedClockFloor(): void {
	const program = database.prepare('EXPLAIN SELECT max(hlc) AS hlc FROM ops').all();
	// An ordered lookup starts at the last entry. The old item-first index starts a scan with Rewind.
	expect(program.map(({ opcode }) => opcode)).toContain('Last');
}

function seedOlderStore(): void {
	database.exec(`
		CREATE TABLE items(id TEXT PRIMARY KEY, title TEXT, status TEXT, deleted INTEGER, updated_at TEXT, clocks TEXT);
		CREATE TABLE ops(seq INTEGER PRIMARY KEY AUTOINCREMENT, op_id TEXT UNIQUE, item_id TEXT, fields TEXT, hlc TEXT, node TEXT, received_at INTEGER);
		CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT);
		INSERT INTO meta VALUES ('db_id', 'legacy-db-id'), ('created_at', '800'), ('pushed_seq', '1');
	`);
	database
		.prepare(
			"INSERT INTO items VALUES ('f', 'Original row title', 'open', 0, 'stored-original-timestamp', ?)"
		)
		.run(JSON.stringify({ title: early }));
}

function seedOp(id: string, hlc: string, fields: string): void {
	database
		.prepare("INSERT INTO ops(op_id, item_id, fields, hlc, node) VALUES (?, 'f', ?, ?, 'fixture')")
		.run(id, fields, hlc);
}

test('upgrading a journal indexes answer delivery receipts with a partial covering index', () => {
	schema.initialize();
	const query = `SELECT 1 FROM item_notes n WHERE n.item_id = ?
		AND instr(n.text, 'Tracker answer ') = 1
		AND instr(n.text, 'Tracker answer ' || ? || ' delivered to ') = 1`;
	const plan = database.prepare('EXPLAIN QUERY PLAN ' + query).all('a', later);
	expect(plan.map(({ detail }) => detail)).toEqual([
		expect.stringMatching(/COVERING INDEX item_notes_answer_receipt/)
	]);
});

test('upgrading a journal lets Hub message polling seek recent notes in clock order', () => {
	schema.initialize();
	database.exec('DROP INDEX IF EXISTS item_notes_hlc');
	database
		.prepare('INSERT INTO item_notes(item_id,hlc,text) VALUES (?,?,?)')
		.run('a', early, 'old');
	schema.initialize();
	const query = `SELECT item_id, hlc, text FROM item_notes
		WHERE hlc >= ? AND (text LIKE 'Hub message %' OR text LIKE 'Reply to Hub message %')
		ORDER BY hlc LIMIT 2000`;
	const plan = database.prepare('EXPLAIN QUERY PLAN ' + query).all(later);
	expect(plan.map(({ detail }) => detail)).toEqual([
		expect.stringMatching(/SEARCH item_notes USING INDEX item_notes_hlc/)
	]);
	expect(database.prepare('SELECT text FROM item_notes').get()?.text).toBe('old');
});
