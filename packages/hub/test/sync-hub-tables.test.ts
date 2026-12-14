import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { syncHubTables } from '../src/lib/data/SyncHubTablesData';
import { serveSyncHubTables } from '../src/routes/api/sync/hub-tables/handleSyncHubTables';
import { homeKey } from '../src/routes/api/hub-home/homeStore';
import type { OverviewBucket } from '../src/routes/api/tracker-overview/trackerOverviewCache.types';

function createMemoryD1(): { db: D1Database; raw: DatabaseSync; batchSizes: number[] } {
	const raw = new DatabaseSync(':memory:');
	const batchSizes: number[] = [];
	const migDir = fileURLToPath(new URL('../db/migrations', import.meta.url));
	for (const file of ['0011-hub-tasks.sql', '0012-hub-operations.sql', '0013-hub-quota.sql']) {
		raw.exec(readFileSync(join(migDir, file), 'utf8'));
	}
	const makeStmt = (sql: string, params: unknown[] = []) => ({
		bind: (...args: unknown[]) => makeStmt(sql, args),
		first: async <T,>() => (raw.prepare(sql).get(...params) as T | undefined) ?? null,
		all: async <T,>() => ({ results: raw.prepare(sql).all(...params) as T[] }),
		run: async () => {
			raw.prepare(sql).run(...params);
			return { success: true };
		},
		_sql: sql,
		_params: params
	});
	const db = {
		prepare: (sql: string) => makeStmt(sql),
		batch: async (stmts: Array<{ _sql: string; _params: unknown[] }>) => {
			batchSizes.push(stmts.length);
			raw.exec('BEGIN');
			try {
				const out = stmts.map((s) => {
					raw.prepare(s._sql).run(...s._params);
					return { success: true };
				});
				raw.exec('COMMIT');
				return out;
			} catch (err) {
				raw.exec('ROLLBACK');
				throw err;
			}
		}
	} as unknown as D1Database;
	return { db, raw, batchSizes };
}

function makeSnapshot(tag: string) {
	return {
		overview: {
			status: 'ready' as const,
			projects: [
				{
					name: 'Harness',
					state: 'active' as const,
					agent: `Agent ${tag}`,
					liveSessions: 1,
					needsYou: 0,
					blocked: 0,
					inProgress: 1,
					open: 0,
					items: [{ id: `t-${tag}`, title: `Task ${tag}`, status: 'in_progress' as const, updatedAt: '2026-12-13T10:00:00.000Z' }]
				}
			],
			machines: [],
			liveSessions: 1
		},
		agents: [
			{
				id: `a-${tag}`,
				name: `Agent ${tag}`,
				state: 'working' as const,
				sessions: 1,
				tasks: [{ itemId: `t-${tag}`, title: `Task ${tag}`, machine: 'mac' }],
				subAgents: { sessions: 0, tasks: [] },
				itemId: null,
				task: 'Triage',
				machine: 'mac',
				model: 'opus',
				since: '2026-12-13T09:00:00.000Z',
				question: null,
				messages: []
			}
		],
		openAsks: [
			{
				itemId: `ask-${tag}`,
				agentId: `a-${tag}`,
				agentName: `Agent ${tag}`,
				title: `Ask ${tag}`,
				question: 'Approve?',
				options: [
					{ label: 'Yes', effect: 'Proceed', recommended: true as const },
					{ label: 'No', effect: 'Hold' }
				],
				since: '2026-12-13T09:30:00.000Z'
			}
		],
		reminders: [
			{
				itemId: `rem-${tag}`,
				title: `Reminder ${tag}`,
				at: '2026-12-14T09:00:00.000Z',
				group: 'work' as const,
				repeats: null,
				updatedAt: '2026-12-13T09:00:00.000Z'
			}
		],
		plans: [
			{
				id: `plan-${tag}`,
				title: `Plan ${tag}`,
				project: 'Harness',
				state: 'in-progress' as const,
				updatedAt: '2026-12-13T09:00:00.000Z',
				total: 2,
				done: 1,
				steps: [{ id: 's1', title: 'Step 1', done: true }]
			}
		],
		scheduled: [
			{
				id: `run-${tag}`,
				title: `Run ${tag}`,
				at: '2026-12-14T10:00:00.000Z',
				agent: `Agent ${tag}`,
				machine: 'mac',
				source: 'tracker' as const,
				recurring: true,
				paused: false
			}
		],
		overdue: [],
		providers: {
			routines: [],
			quota: [
				{
					id: `q-${tag}`,
					provider: 'claude' as const,
					plan: 'Max',
					account: 'sam@example.com',
					readAt: '2026-12-13T10:00:00.000Z',
					limits: [],
					credits: null,
					history: [],
					agents: []
				}
			]
		}
	};
}

test('SyncHubTables isolates two owners, guards older snapshots, clears present empty lists, and reruns idempotently', async () => {
	const { db, raw } = createMemoryD1();
	const rA = await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 1000);
	expect(rA).toEqual({
		syncedAt: 1000,
		skipped: false,
		skippedRows: 0,
		tables: {
			hub_tasks: 1,
			hub_needs_you: 1,
			hub_agents: 1,
			hub_reminders: 1,
			hub_plans: 1,
			hub_scheduled: 1,
			hub_quota: 1
		}
	});
	await syncHubTables(db, 'owner-b', makeSnapshot('b') as never, 1000);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-b')).toEqual([{ id: 't-b' }]);

	const older = await syncHubTables(db, 'owner-a', { agents: [] } as never, 900);
	expect(older.skipped).toBe(true);
	expect(older.syncedAt).toBe(1000);

	const partial = await syncHubTables(db, 'owner-a', { openAsks: [] } as never, 2000);
	expect(partial.skipped).toBe(false);
	expect(raw.prepare('SELECT id FROM hub_needs_you WHERE owner_id = ?').all('owner-a')).toEqual([]);
	expect(raw.prepare('SELECT id FROM hub_needs_you WHERE owner_id = ?').all('owner-b')).toEqual([{ id: 'a-b:ask-b' }]);
	expect(raw.prepare('SELECT id FROM hub_reminders WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 'rem-a' }]);

	await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 3000);
	await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 3000);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);
});

test('1500 tasks use json_each chunked statements (not 1500 INSERTs), duplicate ids last-one-wins, invalid times skipped, half-sources untouched, and D1 errors rethrown', async () => {
	const { db, raw, batchSizes } = createMemoryD1();
	const manyItems = Array.from({ length: 1500 }, (_, i) => ({
		id: `t-${i}`,
		title: `Task ${i}`,
		status: 'in_progress' as const,
		updatedAt: '2026-12-13T10:00:00.000Z'
	}));
	const big = await syncHubTables(
		db,
		'owner-a',
		{
			overview: { status: 'ready', projects: [{ name: 'Harness', state: 'active', items: manyItems }] },
			agents: []
		} as never,
		1000
	);
	expect(big.tables.hub_tasks).toBe(1500);
	// DELETE + 1..3 json_each INSERT statements for 1500 tasks (plus DELETE for agents) — way under 1500!
	expect(batchSizes[0]).toBeLessThanOrEqual(6);
	expect((raw.prepare('SELECT COUNT(*) AS c FROM hub_tasks WHERE owner_id = ?').get('owner-a') as { c: number }).c).toBe(1500);

	// Duplicate IDs (last one wins) + invalid/missing timestamps skipped (never invented as syncedAt)
	const dupAndBad = await syncHubTables(
		db,
		'owner-a',
		{
			openAsks: [
				{ itemId: 'dup', agentId: 'a1', agentName: 'A', title: 'First', question: 'Q1', options: [], since: '2026-12-13T09:00:00.000Z' },
				{ itemId: 'dup', agentId: 'a1', agentName: 'A', title: 'Second', question: 'Q2', options: [], since: '2026-12-13T09:05:00.000Z' },
				{ itemId: 'bad', agentId: 'a1', agentName: 'A', title: 'BadTime', question: 'Q3', options: [], since: 'not-a-date' }
			],
			reminders: [
				{ itemId: 'r1', title: 'Old', at: '2026-12-14T09:00:00.000Z', repeats: null, updatedAt: '2026-12-13T09:00:00.000Z' },
				{ itemId: 'r1', title: 'New', at: '2026-12-14T10:00:00.000Z', repeats: null, updatedAt: '2026-12-13T09:05:00.000Z' },
				{ itemId: 'r-bad', title: 'NoDue', at: '', repeats: null, updatedAt: '2026-12-13T09:05:00.000Z' }
			]
		} as never,
		2000
	);
	expect(dupAndBad.skippedRows).toBe(2);
	expect(dupAndBad.tables.hub_needs_you).toBe(1);
	expect(raw.prepare('SELECT title FROM hub_needs_you WHERE owner_id = ?').all('owner-a')).toEqual([{ title: 'Second' }]);
	expect(raw.prepare('SELECT title FROM hub_reminders WHERE owner_id = ?').all('owner-a')).toEqual([{ title: 'New' }]);

	// Half a source: agents WITHOUT overview leaves hub_tasks untouched; scheduled WITHOUT providers.routines leaves hub_scheduled untouched
	await syncHubTables(
		db,
		'owner-a',
		{ scheduled: [{ id: 's1', title: 'Run', at: '2026-12-14T10:00:00.000Z', agent: null, machine: null, source: 'tracker', recurring: false, paused: false }], overdue: [], providers: { routines: [], quota: null } } as never,
		2500
	);
	expect(raw.prepare('SELECT id FROM hub_scheduled WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 's1' }]);
	await syncHubTables(
		db,
		'owner-a',
		{ agents: [], scheduled: [], overdue: [], providers: { routines: null, quota: null } } as never,
		3000
	);
	// hub_tasks still has 1500 rows (overview was absent); hub_scheduled still has s1 (providers.routines was null)
	expect((raw.prepare('SELECT COUNT(*) AS c FROM hub_tasks WHERE owner_id = ?').get('owner-a') as { c: number }).c).toBe(1500);
	expect(raw.prepare('SELECT id FROM hub_scheduled WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 's1' }]);

	// latestStoredSyncedAt rethrows real D1 errors (only 'no such table' is ignored)
	const brokenDb = {
		prepare: () => ({
			bind: () => ({
				first: async () => {
					throw new Error('D1_NETWORK_TIMEOUT');
				}
			})
		})
	} as unknown as D1Database;
	await expect(syncHubTables(brokenDb, 'owner-a', {}, 4000)).rejects.toThrow('D1_NETWORK_TIMEOUT');
});

test('POST /api/sync/hub-tables enforces same-origin, 401 signed out, and preserves rows on failed source', async () => {
	const { db, raw } = createMemoryD1();
	await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 1000);

	const failingBucket = {
		get: async () => {
			throw new Error('r2-down');
		},
		put: async () => {}
	} as unknown as OverviewBucket;

	expect(
		(
			await serveSyncHubTables(
				new Request('https://hub.example/api/sync/hub-tables', { method: 'POST', headers: { origin: 'https://evil.example' } }),
				{ db, bucket: failingBucket, resolveOwner: async () => 'owner-a' }
			)
		).status
	).toBe(403);

	expect(
		(
			await serveSyncHubTables(
				new Request('https://hub.example/api/sync/hub-tables', { method: 'POST', headers: { origin: 'https://hub.example' } }),
				{ db, bucket: failingBucket, resolveOwner: async () => null }
			)
		).status
	).toBe(401);

	const failed = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', { method: 'POST', headers: { origin: 'https://hub.example' } }),
		{ db, bucket: failingBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(failed.status).toBe(502);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);

	const key = await homeKey('owner-a');
	const store = new Map<string, string>([
		[key, JSON.stringify({ receivedAt: 5000, snapshot: { ...makeSnapshot('a2'), overview: { status: 'unavailable' } } })]
	]);
	const okBucket = {
		get: async (k: string) => (store.has(k) ? { text: async () => store.get(k)! } : null),
		put: async () => {}
	} as unknown as OverviewBucket;
	const ok = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', { method: 'POST', headers: { origin: 'https://hub.example' } }),
		{ db, bucket: okBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(ok.status).toBe(200);
	expect(await ok.json()).toMatchObject({ syncedAt: 5000, skipped: false, tables: { hub_agents: 1, hub_quota: 1 } });
});
