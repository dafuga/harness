import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	itemSql,
	noteSql
} from '../../src/services/projects-sessions/tracker-phone-replica-service/phoneReplicaQueries';

const CUTOFF = '2026-10-22T00:00:00.000Z';

function makeStore() {
	const clock = { t: Date.parse('2026-11-21T10:00:00Z') };
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, 'fixture-node', { now: () => clock.t });
	return { db, store, clock };
}

test('item sql projects an open item with its project fallback and flags', () => {
	const { db, store } = makeStore();
	store.appendLocal({
		itemId: 'item1',
		fields: { title: 'Task one', status: 'open', agent: 'harness' }
	});
	const rows = db.prepare(itemSql).all(CUTOFF) as Array<Record<string, unknown>>;
	expect(rows).toHaveLength(1);
	expect(rows[0]).toMatchObject({
		id: 'item1',
		status: 'open',
		title: 'Task one',
		project: 'harness'
	});
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-phone-replica-service-phone-replica-queries',
			symbol: 'itemSql',
			state: 'item-sql-returns-visible-open-items',
			evidence: 'examples-cases',
			file: 'item-sql-returns-visible-open-items.json'
		},
		[
			{
				name: 'open item with agent fallback is projected',
				input: { itemId: 'item1', status: 'open', agent: 'harness' },
				output: {
					id: rows[0].id,
					status: rows[0].status,
					title: rows[0].title,
					project: rows[0].project
				}
			}
		]
	);
});

test('item sql drops sensitive, deleted, untitled and unknown-status items', () => {
	const { db, store } = makeStore();
	store.appendLocal({ itemId: 'ok1', fields: { title: 'A', status: 'open' } });
	store.appendLocal({ itemId: 's1', fields: { title: 'S', status: 'open', sensitive: 1 } });
	store.appendLocal({ itemId: 'd1', fields: { title: 'D', status: 'open', deleted: 1 } });
	store.appendLocal({ itemId: 'n1', fields: { status: 'open' } });
	store.appendLocal({ itemId: 'w1', fields: { title: 'W', status: 'weird' } });
	const ids = (db.prepare(itemSql).all(CUTOFF) as Array<{ id: string }>).map((r) => r.id);
	expect(ids).toEqual(['ok1']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-phone-replica-service-phone-replica-queries',
			symbol: 'itemSql',
			state: 'item-sql-excludes-hidden-items',
			evidence: 'examples-cases',
			file: 'item-sql-excludes-hidden-items.json'
		},
		[
			{ name: 'plain open item is kept', input: { itemId: 'ok1' }, output: ['ok1'] },
			{ name: 'sensitive item is dropped', input: { itemId: 's1', sensitive: 1 }, output: [] },
			{ name: 'deleted item is dropped', input: { itemId: 'd1', deleted: 1 }, output: [] },
			{ name: 'untitled item is dropped', input: { itemId: 'n1' }, output: [] },
			{ name: 'unknown status is dropped', input: { itemId: 'w1', status: 'weird' }, output: [] }
		]
	);
});

test('item sql keeps old unresolved asks and puts open items first', () => {
	const { db, store, clock } = makeStore();
	clock.t = Date.parse('2026-09-01T00:00:00Z');
	store.appendLocal({ itemId: 'old-done', fields: { title: 'Old', status: 'done' } });
	store.appendLocal({
		itemId: 'old-ask',
		fields: { title: 'Ask', status: 'done', needs_daniel: 1, resolved: 0, question: 'Q?' }
	});
	clock.t = Date.parse('2026-11-21T10:00:00Z');
	store.appendLocal({ itemId: 'fresh-done', fields: { title: 'Fresh', status: 'done' } });
	store.appendLocal({ itemId: 'open1', fields: { title: 'Open', status: 'open' } });
	const ids = (db.prepare(itemSql).all(CUTOFF) as Array<{ id: string }>).map((r) => r.id);
	expect(ids).toEqual(['open1', 'old-ask', 'fresh-done']);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-phone-replica-service-phone-replica-queries',
			symbol: 'itemSql',
			state: 'item-sql-retention-and-ordering',
			evidence: 'examples-cases',
			file: 'item-sql-retention-and-ordering.json'
		},
		[
			{ name: 'old closed item is excluded', input: { itemId: 'old-done' }, output: 'excluded' },
			{ name: 'old unresolved ask is kept', input: { itemId: 'old-ask' }, output: 'kept' },
			{ name: 'open items sort first', input: { ids }, output: ids }
		]
	);
});

test('note sql returns the ten newest notes with actor or node as author', () => {
	const { db, store } = makeStore();
	store.appendLocal({ itemId: 'item1', fields: { title: 'T', 'note+': 'first' }, actor: 'Ana' });
	store.appendLocal({ itemId: 'item1', fields: { 'note+': 'second' } });
	const rows = db.prepare(noteSql).all('item1') as Array<{ text: string; author: string }>;
	expect(rows.map((r) => r.text)).toEqual(['second', 'first']);
	expect(rows[0].author).toBe('fixture-node');
	expect(rows[1].author).toBe('Ana');
	for (let i = 0; i < 12; i++) store.appendLocal({ itemId: 'item1', fields: { 'note+': 'n' + i } });
	expect(db.prepare(noteSql).all('item1')).toHaveLength(10);
	expect(db.prepare(noteSql).all('empty-item')).toEqual([]);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-phone-replica-service-phone-replica-queries',
			symbol: 'noteSql',
			state: 'note-sql-newest-first-with-author-and-limit',
			evidence: 'examples-cases',
			file: 'note-sql-newest-first-with-author-and-limit.json'
		},
		[
			{ name: 'two notes newest first', input: 'item1', output: ['second', 'first'] },
			{ name: 'limit caps at ten notes', input: 'item1 after 14 notes', output: 10 },
			{ name: 'item without notes is empty', input: 'empty-item', output: [] }
		]
	);
});
