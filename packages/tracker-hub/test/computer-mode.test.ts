import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, test } from 'vitest';
import type {
	ComputerModeCaller,
	ComputerProjectionRow
} from '../src/lib/projects-sessions/protocol/computerMode.types';
import { routeComputerMode } from '../src/lib/projects-sessions/protocol/computerModeRoutes';
import {
	canAcceptComputerWork,
	reconcileDrainingComputer
} from '../src/lib/projects-sessions/protocol/computerModeStore';
import { initializeTrackerHub } from '../src/lib/projects-sessions/store/trackerHubSchema';

const baseNow = Date.parse('2026-12-20T10:00:00.000Z');
const admin: ComputerModeCaller = { verified: 'admin', key: 'admin-key-123456', actor: 'owner' };

function createFixture() {
	const db = new DatabaseSync(':memory:');
	const revoked = new Set<string>();
	const storage = {
		transactionSync<T>(fn: () => T) {
			db.exec('BEGIN');
			try {
				const out = fn();
				db.exec('COMMIT');
				return out;
			} catch (err) {
				db.exec('ROLLBACK');
				throw err;
			}
		},
		sql: {
			exec(query: string, ...values: SQLInputValue[]) {
				if (/^\s*CREATE\s+|^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+(review|start)_backfill/.test(query)) {
					db.exec(query);
					return { one: () => undefined, toArray: () => [] };
				}
				const rows = db.prepare(query).all(...values);
				return { one: () => rows[0], toArray: () => rows };
			}
		}
	} as unknown as DurableObjectStorage;
	initializeTrackerHub(storage, 'mock-computers-db', baseNow);
	const seed = (node: string, sample: Record<string, unknown>, updatedAt = baseNow) =>
		db
			.prepare('INSERT OR REPLACE INTO machines(node, sample, updated_at) VALUES (?, ?, ?)')
			.run(node, JSON.stringify(sample), updatedAt);
	const seedTimer = (job: string, holder: string) =>
		db
			.prepare(
				'INSERT OR REPLACE INTO job_owners(job, owner, generation, holder, expires) VALUES (?, ?, ?, ?, ?)'
			)
			.run(job, 'mac', 1, holder, baseNow + 30_000);
	const call = (
		method: string,
		path: string,
		opts: { body?: unknown; caller?: ComputerModeCaller; query?: string } = {}
	) =>
		routeComputerMode(
			{ storage, isRevoked: (k) => revoked.has(k), now: () => baseNow },
			{
				method,
				path,
				query: opts.query ? new URLSearchParams(opts.query) : undefined,
				body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
				caller: opts.caller
			}
		)!;
	return { storage, revoked, seed, seedTimer, call, close: () => db.close() };
}

test('MOCK GET /api/computers projects real machines, load, parts and timers without sample fallback', async () => {
	const f = createFixture();
	try {
		f.seed('primary', {
			project: 'harness',
			at: baseNow - 5_000,
			load: { cpu: 42, memory: 86, disk: 51 },
			activeAgents: 2,
			activeTests: 1,
			testSlotLimit: 4,
			testParts: [{ id: 'tracker-hub:unit', role: 'runner', status: 'running' }]
		});
		f.seed('nuc', { project: 'harness', at: baseNow - 120_000 });
		f.seedTimer('starts', 'primary');
		const res = f.call('GET', '/api/computers', { caller: admin });
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('no-store');
		const data = (await res.json()) as { computers: ComputerProjectionRow[] };
		expect(data.computers[0]).toMatchObject({
			id: 'nuc',
			online: false,
			status: 'offline',
			mode: 'active',
			lastSeenAt: baseNow - 120_000,
			load: { cpu: null, memory: null, disk: null },
			timersOwned: []
		});
		expect(data.computers[1]).toMatchObject({
			id: 'primary',
			online: true,
			status: 'online',
			load: { cpu: 42, memory: 86, disk: 51 },
			testSlots: { used: 1, limit: 4 },
			testParts: [{ id: 'tracker-hub:unit', role: 'runner', status: 'running' }],
			timersOwned: ['starts']
		});
	} finally {
		f.close();
	}
});

test('MOCK authorization refuses revoked keys, shared callers and out-of-scope requests', async () => {
	const f = createFixture();
	try {
		f.seed('primary', { project: 'harness', at: baseNow, activeAgents: 1 });
		f.seed('other', { project: 'other-proj', at: baseNow });
		f.revoked.add('revoked-01');
		const body = { mode: 'pause', project: 'harness', revision: 0, requestId: 'r-auth' };
		const post = (caller: ComputerModeCaller) =>
			f.call('POST', '/api/computers/primary/mode', { caller, body });
		expect(f.call('GET', '/api/computers').status).toBe(401);
		expect(await post({ verified: 'admin', key: 'revoked-01' }).json()).toMatchObject({
			ok: false,
			code: 'REVOKED_KEY'
		});
		expect(post({ verified: 'shared', key: 'sh-1' }).status).toBe(401);
		expect(
			post({ verified: 'node', key: 'n1', projects: ['other-proj'], hosts: ['primary'] }).status
		).toBe(403);
		expect(
			post({ verified: 'node', key: 'n2', projects: ['harness'], hosts: ['nuc'] }).status
		).toBe(403);
		const scoped = (await f
			.call('GET', '/api/computers', {
				caller: { verified: 'node', key: 'n3', projects: ['harness'], hosts: ['primary'] }
			})
			.json()) as { computers: ComputerProjectionRow[] };
		expect(scoped.computers.map((c) => c.id)).toEqual(['primary']);
	} finally {
		f.close();
	}
});

test('MOCK drain refuses new work, auto-pauses when idle, enforces revisions and resumes', async () => {
	const f = createFixture();
	try {
		f.seed('primary', { project: 'harness', at: baseNow, activeAgents: 1, activeTests: 1 });
		const send = (mode: string, revision: number, requestId: string) =>
			f.call('POST', '/api/computers/primary/mode', {
				caller: admin,
				body: { mode, project: 'harness', revision, requestId }
			});
		expect(await send('drain', 0, 'd-1').json()).toMatchObject({
			ok: true,
			mode: 'draining',
			revision: 1,
			idempotentReplay: false
		});
		expect(canAcceptComputerWork(f.storage.sql, 'primary').code).toBe('COMPUTER_DRAINING');
		const tick = (activeAgents: number, activeTests: number, offset: number) =>
			reconcileDrainingComputer(f.storage, {
				computerId: 'primary',
				activeAgents,
				activeTests,
				now: baseNow + offset
			});
		expect(tick(0, 1, 1)).toBe('draining');
		expect(tick(0, 0, 2)).toBe('paused');
		expect(canAcceptComputerWork(f.storage.sql, 'primary').code).toBe('COMPUTER_PAUSED');
		expect(send('resume', 1, 'r-stale').status).toBe(409);
		expect(await send('resume', 2, 'r-ok').json()).toMatchObject({
			ok: true,
			mode: 'active',
			revision: 3
		});
		expect(canAcceptComputerWork(f.storage.sql, 'primary')).toEqual({
			allowed: true,
			mode: 'active'
		});
	} finally {
		f.close();
	}
});

test('MOCK idempotent retries replay prior decision and reject conflicts or spoofing', async () => {
	const f = createFixture();
	try {
		f.seed('nuc', { project: 'harness', at: baseNow - 120_000, activeAgents: 0, activeTests: 0 });
		const send = (body: unknown, id = 'nuc') =>
			f.call('POST', `/api/computers/${id}/mode`, { caller: admin, body });
		const base = { mode: 'drain', project: 'harness', revision: 0, requestId: 'idem-1' };
		expect(await send(base).json()).toMatchObject({ ok: true, mode: 'paused', revision: 1 });
		expect(await send(base).json()).toMatchObject({
			ok: true,
			mode: 'paused',
			revision: 1,
			idempotentReplay: true
		});
		const list = (await f.call('GET', '/api/computers', { caller: admin }).json()) as {
			computers: ComputerProjectionRow[];
		};
		expect(list.computers[0]).toMatchObject({ status: 'offline', mode: 'paused', online: false });
		expect(send({ ...base, mode: 'resume' }).status).toBe(409);
		expect(send({ ...base, requestId: 'miss' }, 'missing').status).toBe(404);
		expect(send({ ...base, requestId: 'spoof', accountId: 'other' }).status).toBe(400);
		expect(send({ ...base, requestId: 'bad', mode: 'reboot' }).status).toBe(400);
	} finally {
		f.close();
	}
});
