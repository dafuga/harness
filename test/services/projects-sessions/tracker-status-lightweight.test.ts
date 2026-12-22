import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test } from 'vitest';
import { TrackerSchemaAdapter } from '../../../src/adapters/projects-sessions/TrackerSchemaAdapter';
import type { SqliteDatabase } from '../../../src/core/development-tooling/sqliteTypes';
import { trackerSupervisorStatus } from '../../../src/services/projects-sessions/tracker-supervisor-service/trackerSupervisorStatus';
import type { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';

const NOW = 1_000_000;
let db: DatabaseSync;
afterEach(() => db?.close());

test('trackerSupervisorStatus queries scheduler once without item_notes or chase view joins', () => {
	const { queries, scheduler, runtime, calls } = statusFixture();
	const result = trackerSupervisorStatus(
		runtime,
		new Date(NOW).toISOString(),
		undefined,
		scheduler as never
	);
	expect(calls()).toBe(1);
	expect(queries.some((sql) => /\bitem_notes\b/i.test(sql))).toBe(false);
	expect(queries.some((sql) => /\btracker_item_chases\b/i.test(sql))).toBe(false);
	const autolaunch = result.autolaunch as unknown as {
		stuck: { id: string }[];
		ready: { id: string }[];
		skipped: { id: string; reason: string }[];
	};
	expect(autolaunch.stuck.map((item) => item.id)).toEqual(['i1', 'i3']);
	expect(autolaunch.ready.map((item) => item.id)).toEqual(['i1', 'i2']);
	expect(autolaunch.skipped.map((item) => [item.id, item.reason])).toEqual([
		['i3', 'waiting on Daniel']
	]);
});

test('trackerSupervisorStatus uses active spoke scheduler for request waits when runtime.scheduler is undefined', () => {
	const { scheduler, runtime } = statusFixture({ attachRuntimeScheduler: false });
	const result = trackerSupervisorStatus(
		runtime,
		new Date(NOW).toISOString(),
		undefined,
		scheduler as never
	);
	const autolaunch = result.autolaunch as unknown as {
		computers: { computer: string; state: string }[];
		ready: { id: string }[];
		skipped: { id: string; reason: string }[];
	};
	expect(autolaunch.computers.find((c) => c.computer === 'daniel-primary-mbp')?.state).toBe(
		'polling'
	);
	expect(autolaunch.ready.map((item) => item.id)).toEqual(['i1', 'i2']);
	expect(autolaunch.skipped.map((item) => [item.id, item.reason])).toEqual([
		['i3', 'waiting on Daniel']
	]);
});

function seedItems(database: DatabaseSync) {
	new TrackerSchemaAdapter(database, { now: () => NOW, databaseId: () => 'fixture' }).initialize();
	const insert = database.prepare(
		`INSERT INTO items(id, title, status, kind, deleted, auto, needs_daniel, resolved, clocks)
		 VALUES (?, ?, 'open', 'task', 0, ?, ?, 0, '{}')`
	);
	insert.run('i1', 'Old ready', 'tok-1', 0);
	insert.run('i2', 'Fresh ready', 'tok-2', 0);
	insert.run('i3', 'Old flagged', 'tok-3', 1);
	database
		.prepare('INSERT INTO item_notes(item_id, hlc, node, text) VALUES (?, ?, ?, ?)')
		.run('i1', '000000000500000-000000-n', 'n', 'history note');
}

function makeScheduler() {
	let statusCalls = 0;
	const oldAt = new Date(NOW - 600_000).toISOString();
	const freshAt = new Date(NOW - 60_000).toISOString();
	const reason = 'ready but has not started';
	const allStuck = [
		{ id: 'i1', title: 'Old ready', computer: 'box', reason, requested_at: oldAt },
		{ id: 'i2', title: 'Fresh ready', computer: 'box', reason, requested_at: freshAt },
		{
			id: 'i3',
			title: 'Old flagged',
			computer: 'box',
			reason: 'waiting on Daniel (flagged)',
			requested_at: oldAt
		}
	];
	const scheduler = {
		status: (minimumAge = 300_000) => {
			statusCalls++;
			return {
				enabled: true,
				stuck: allStuck.filter((item) => NOW - Date.parse(item.requested_at) >= minimumAge)
			};
		},
		runnerStatus: () => ({ enabled: true, last_tick_at: new Date(NOW).toISOString() })
	};
	return { scheduler, calls: () => statusCalls };
}

function statusFixture({ attachRuntimeScheduler = true } = {}) {
	db = new DatabaseSync(':memory:');
	seedItems(db);
	const queries: string[] = [];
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
			queries.push(sql);
			return db.prepare(sql);
		}
	};
	const { scheduler, calls } = makeScheduler();
	const runtime = {
		store: { node: 'daniel-primary-mbp', dbId: 'fixture', database: wrapped, maxSeq: () => 1 },
		role: 'spoke',
		now: () => NOW,
		machines: { rows: () => [] },
		backups: {},
		spokeStatus: () => ({ connected: true, pending_push: 0 }),
		scheduler: attachRuntimeScheduler ? scheduler : undefined
	} as unknown as TrackerNativeRuntimeService;
	return { queries, scheduler, runtime, calls };
}
