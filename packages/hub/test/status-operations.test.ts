import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { syncHubTables } from '../src/lib/data/SyncHubTablesData';
import { serveReadQuota } from '../src/routes/api/status/quota/handleQuota';
import { serveReadOverviewStatus } from '../src/routes/api/status/overview/handleOverviewStatus';

function createMemoryD1(): D1Database {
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
	return {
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
}

const brokenDb = {
	prepare: () => ({
		bind: () => ({
			first: async () => {
				throw new Error('d1-offline');
			}
		})
	})
} as unknown as D1Database;

test('ReadOverviewStatus returns 401 signed out, NOT_SYNCED before sync, owner-isolated counts after sync, and D1_READ_FAILED on error', async () => {
	const db = createMemoryD1();
	const req = () => new Request('https://hub.example/api/status/overview');

	// Signed out -> 401
	expect((await serveReadOverviewStatus(req(), { db, resolveOwner: async () => null })).status).toBe(401);

	// Never synced -> 404 NOT_SYNCED (never fabricated zeros)
	const notSynced = await serveReadOverviewStatus(req(), { db, resolveOwner: async () => 'owner-a' });
	expect(notSynced.status).toBe(404);
	expect(await notSynced.json()).toEqual({ error: 'NOT_SYNCED' });

	// Sync owner-a only -> owner-a gets counts + syncedAt, owner-b still gets NOT_SYNCED
	await syncHubTables(
		db,
		'owner-a',
		{
			overview: { status: 'ready', projects: [] },
			agents: [
				{
					id: 'a1',
					name: 'Astra',
					state: 'working',
					sessions: 1,
					tasks: [{ itemId: 't1', title: 'Build', machine: 'mac' }],
					subAgents: { sessions: 0, tasks: [] },
					itemId: null,
					task: 'Build',
					machine: 'mac',
					model: 'opus',
					since: '2026-12-13T09:00:00.000Z',
					question: null,
					messages: []
				}
			],
			openAsks: [
				{
					itemId: 'ask1',
					agentId: 'a1',
					agentName: 'Astra',
					title: 'Approve?',
					question: 'Ship?',
					options: [
						{ label: 'Yes', effect: 'Ship', recommended: true },
						{ label: 'No', effect: 'Hold' }
					],
					since: '2026-12-13T09:00:00.000Z'
				}
			],
			reminders: [
				{
					itemId: 'r1',
					title: 'Check build',
					at: '2026-12-14T09:00:00.000Z',
					group: 'work',
					repeats: null,
					updatedAt: '2026-12-13T09:00:00.000Z'
				}
			]
		} as never,
		4200
	);

	const okA = await serveReadOverviewStatus(req(), { db, resolveOwner: async () => 'owner-a' });
	expect(okA.status).toBe(200);
	expect(await okA.json()).toEqual({
		overview: {
			activeTasksCount: 1,
			blockedTasksCount: 0,
			needsYouCount: 1,
			activeAgentsCount: 1,
			upcomingRemindersCount: 1,
			syncedAt: 4200
		}
	});
	// Owner B cannot see Owner A's counts
	const isolatedB = await serveReadOverviewStatus(req(), { db, resolveOwner: async () => 'owner-b' });
	expect(isolatedB.status).toBe(404);
	expect(await isolatedB.json()).toEqual({ error: 'NOT_SYNCED' });

	// D1 failure -> 500 D1_READ_FAILED (never zeros)
	const failed = await serveReadOverviewStatus(req(), { db: brokenDb, resolveOwner: async () => 'owner-a' });
	expect(failed.status).toBe(500);
	expect(await failed.json()).toEqual({ error: 'D1_READ_FAILED' });
});

test('ReadQuota reads hub_quota with 401 signed out, owner isolation, and D1_READ_FAILED on error', async () => {
	const db = createMemoryD1();
	const req = () => new Request('https://hub.example/api/status/quota');

	expect((await serveReadQuota(req(), { db, resolveOwner: async () => null })).status).toBe(401);

	await syncHubTables(
		db,
		'owner-a',
		{
			providers: {
				routines: null,
				quota: [
					{
						id: 'q1',
						provider: 'claude',
						plan: 'Max',
						account: 'sam@example.com',
						readAt: '2026-12-13T10:00:00.000Z',
						limits: [{ id: 'l1', label: 'Daily', left: 80, resetsAt: null }],
						credits: null,
						history: [],
						agents: []
					}
				]
			}
		} as never,
		6000
	);

	const okA = await serveReadQuota(req(), { db, resolveOwner: async () => 'owner-a' });
	expect(okA.status).toBe(200);
	const bodyA = (await okA.json()) as { quota: Array<{ id: string }>; syncedAt: number };
	expect(bodyA.syncedAt).toBe(6000);
	expect(bodyA.quota[0].id).toBe('q1');

	// Owner B does not see Owner A's quota
	const okB = await serveReadQuota(req(), { db, resolveOwner: async () => 'owner-b' });
	expect(okB.status).toBe(200);
	expect(await okB.json()).toEqual({ quota: null, quotaUsage: null, syncedAt: null });

	// D1 failure -> 500 D1_READ_FAILED
	const failed = await serveReadQuota(req(), { db: brokenDb, resolveOwner: async () => 'owner-a' });
	expect(failed.status).toBe(500);
	expect(await failed.json()).toEqual({ error: 'D1_READ_FAILED' });
});
