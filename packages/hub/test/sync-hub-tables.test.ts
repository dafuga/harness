import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { syncHubTables } from '../src/lib/data/SyncHubTablesData';
import { serveSyncHubTables } from '../src/routes/api/sync/hub-tables/handleSyncHubTables';
import { homeKey } from '../src/routes/api/hub-home/homeStore';
import type { OverviewBucket } from '../src/routes/api/tracker-overview/trackerOverviewCache.types';

function createMemoryD1(): { db: D1Database; raw: DatabaseSync } {
	const raw = new DatabaseSync(':memory:');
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
	return { db, raw };
}

function makeSnapshot(tag: string) {
	return {
		overview: { status: 'unavailable' as const },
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
		providers: {
			routines: null,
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

test('SyncHubTables isolates two owners, handles partial/empty sources, guards older snapshots, and reruns idempotently', async () => {
	const { db, raw } = createMemoryD1();
	const rA = await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 1000);
	expect(rA).toEqual({
		syncedAt: 1000,
		skipped: false,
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
	// Second owner writes independently without affecting owner-a
	await syncHubTables(db, 'owner-b', makeSnapshot('b') as never, 1000);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-b')).toEqual([{ id: 't-b' }]);

	// Older snapshot never overwrites newer data
	const older = await syncHubTables(db, 'owner-a', { agents: [] } as never, 900);
	expect(older.skipped).toBe(true);
	expect(older.syncedAt).toBe(1000);
	expect(raw.prepare('SELECT id FROM hub_agents WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 'a-a' }]);

	// Partial source: absent fields untouched, present empty list [] clears ONLY that owner's table
	const partial = await syncHubTables(db, 'owner-a', { openAsks: [] } as never, 2000);
	expect(partial.skipped).toBe(false);
	expect(partial.tables.hub_needs_you).toBe(0);
	expect(raw.prepare('SELECT id FROM hub_needs_you WHERE owner_id = ?').all('owner-a')).toEqual([]);
	expect(raw.prepare('SELECT id FROM hub_needs_you WHERE owner_id = ?').all('owner-b')).toEqual([{ id: 'a-b:ask-b' }]);
	// Absent reminders/agents/tasks remain intact for owner-a
	expect(raw.prepare('SELECT id FROM hub_reminders WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 'rem-a' }]);
	expect(raw.prepare('SELECT id FROM hub_agents WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 'a-a' }]);

	// Rerun with identical snapshot produces identical rows
	const rerun = await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 3000);
	expect(rerun.tables.hub_tasks).toBe(1);
	const rerunAgain = await syncHubTables(db, 'owner-a', makeSnapshot('a') as never, 3000);
	expect(rerunAgain.tables.hub_tasks).toBe(1);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);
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

	// Cross-origin -> 403
	const badOrigin = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', {
			method: 'POST',
			headers: { origin: 'https://evil.example' }
		}),
		{ db, bucket: failingBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(badOrigin.status).toBe(403);

	// Signed out -> 401
	const signedOut = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', {
			method: 'POST',
			headers: { origin: 'https://hub.example' }
		}),
		{ db, bucket: failingBucket, resolveOwner: async () => null }
	);
	expect(signedOut.status).toBe(401);

	// Failed source -> 502 and existing rows preserved!
	const failed = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', {
			method: 'POST',
			headers: { origin: 'https://hub.example' }
		}),
		{ db, bucket: failingBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(failed.status).toBe(502);
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);

	// Empty/absent snapshot -> 200 skipped:true, existing rows preserved
	const emptyBucket = { get: async () => null, put: async () => {} } as unknown as OverviewBucket;
	const missing = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', {
			method: 'POST',
			headers: { origin: 'https://hub.example' }
		}),
		{ db, bucket: emptyBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(missing.status).toBe(200);
	expect(await missing.json()).toMatchObject({ skipped: true });
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a' }]);

	// Valid published snapshot -> 200 and updates rows
	const key = await homeKey('owner-a');
	const store = new Map<string, string>([
		[key, JSON.stringify({ receivedAt: 5000, snapshot: makeSnapshot('a2') })]
	]);
	const okBucket = {
		get: async (k: string) => (store.has(k) ? { text: async () => store.get(k)! } : null),
		put: async () => {}
	} as unknown as OverviewBucket;
	const ok = await serveSyncHubTables(
		new Request('https://hub.example/api/sync/hub-tables', {
			method: 'POST',
			headers: { origin: 'https://hub.example' }
		}),
		{ db, bucket: okBucket, resolveOwner: async () => 'owner-a' }
	);
	expect(ok.status).toBe(200);
	expect(await ok.json()).toMatchObject({ syncedAt: 5000, skipped: false, tables: { hub_tasks: 1, hub_quota: 1 } });
	expect(raw.prepare('SELECT id FROM hub_tasks WHERE owner_id = ?').all('owner-a')).toEqual([{ id: 't-a2' }]);
});
