import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { JobFence, recordJobResult } from '../src/lib/projects-sessions/store/jobFence';
import { initializeTrackerHub } from '../src/lib/projects-sessions/store/trackerHubSchema';
import { expect, test } from 'vitest';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';
import { phaseFiveFixture } from './support/phaseFiveFixture';

const importToken = 'mock-admin';
const secret = 'mock-primary';
const owner = '11111111-1111-4111-8111-111111111111';
const options = {
	importToken,
	dbId: 'mock-db',
	nodeSecrets: { TRACKER_JOBS_NODE: 'primary', TRACKER_NODE_SECRET_PRIMARY: secret }
};

function client(hub: HubWorkerFixture, job: string) {
	const select = async (owner: string, generation: number) =>
		(
			await hub.fetch('/admin/job-owner', {
				method: 'POST',
				headers: { authorization: 'Bearer ' + importToken },
				body: JSON.stringify({ job, owner, generation })
			})
		).json();
	const lease = async (action: string, generation: number, operation: string, extra = {}) =>
		(
			await hub.send({
				method: 'POST',
				node: 'primary',
				secret,
				path: '/sync/job-fence',
				text: JSON.stringify({
					job,
					action,
					generation,
					operation,
					owner,
					db_id: options.dbId,
					cursor: 0,
					...extra
				})
			})
		).json();
	return { select, lease };
}

test('MOCK independent jobs, caught-up owner, replay, renewal and handoff in both directions', async () => {
	const fixture = phaseFiveFixture({ mock: true });
	const hub = await startHubWorker(options);
	try {
		const { select, lease } = client(hub, 'starts');
		const other = client(hub, 'reviews');
		const denied = { allowed: false };
		expect(await lease('acquire', 0, 'disabled')).toMatchObject(denied);
		expect(await select('mac', 0)).toMatchObject({ allowed: true, generation: 1 });
		expect(await lease('acquire', 1, 'stale', { db_id: 'old' })).toMatchObject(denied);
		expect(await lease('acquire', 1, 'ahead', { cursor: 1 })).toMatchObject(denied);
		expect(await lease('acquire', 1, 'first')).toMatchObject({ allowed: true, generation: 2 });
		expect(await lease('renew', 2, 'wrong', { owner: crypto.randomUUID() })).toMatchObject(denied);
		expect(await lease('renew', 2, 'renew')).toMatchObject({ allowed: true });
		expect(await lease('renew', 2, 'renew')).toMatchObject(denied);
		expect(await select('worker', 2)).toMatchObject(denied);
		await other.select('mac', 0);
		expect(await other.lease('acquire', 1, 'first')).toMatchObject({ allowed: true });
		expect(await lease('record', 2, 'effect', { result: 'sent' })).toMatchObject({ allowed: true });
		expect(await lease('record', 2, 'effect', { result: 'changed' })).toMatchObject({
			...denied,
			result: 'sent'
		});
		expect(await lease('release', 2, 'release')).toMatchObject({ allowed: true });
		expect(await select('worker', 2)).toMatchObject({ allowed: true, generation: 3 });
		expect(await lease('record', 2, 'late', { result: 'bad' })).toMatchObject(denied);
		expect(await other.lease('renew', 2, 'next')).toMatchObject({ allowed: true });
		expect(await select('mac', 3)).toMatchObject({ allowed: true, generation: 4 });
		expect(await lease('acquire', 4, 'reverse')).toMatchObject({ allowed: true, generation: 5 });
		expect(await lease('record', 5, 'effect', { result: 'again' })).toMatchObject({
			...denied,
			result: 'sent'
		});
		expect(fixture.effects).toHaveLength(0);
	} finally {
		await hub.stop();
	}
});

function sqliteStorage(db: DatabaseSync) {
	return {
		transactionSync<T>(fn: () => T) {
			db.exec('BEGIN');
			try {
				const result = fn();
				db.exec('COMMIT');
				return result;
			} catch (error) {
				db.exec('ROLLBACK');
				throw error;
			}
		},
		sql: {
			exec(query: string, ...values: SQLInputValue[]) {
				if (query.includes('CREATE TABLE')) return db.exec(query);
				const rows = db.prepare(query).all(...values);
				return { one: () => rows[0], toArray: () => rows };
			}
		}
	} as unknown as DurableObjectStorage;
}

test('MOCK exact expiry after renewal, rollback and result recovery across owners', () => {
	const fixture = phaseFiveFixture({ mock: true });
	const now = () => fixture.options.now!();
	const db = new DatabaseSync(':memory:');
	try {
		const storage = sqliteStorage(db);
		initializeTrackerHub(storage, 'mock-db', now());
		const jobs = new JobFence(storage, now, 'primary');
		const job = 'starts';
		const request = (action: string, generation: number, operation: string) =>
			jobs.request(
				'primary',
				{
					job,
					owner,
					db_id: 'mock-db',
					cursor: 0,
					action,
					generation,
					operation,
					result: 'accepted'
				},
				'mock-db'
			);
		jobs.select({ job, owner: 'mac', generation: 0 });
		const first = request('acquire', 1, 'A');
		expect(first.expiresAt).toBe(now() + 30000);
		fixture.at(first.expiresAt - 1);
		const next = request('renew', 2, 'B');
		expect(next.expiresAt).toBe(now() + 30000);
		expect(request('record', 2, 'done').allowed).toBe(true);
		fixture.at(first.expiresAt);
		expect(jobs.select({ job, owner: 'worker', generation: 2 }).allowed).toBe(false);
		fixture.at(next.expiresAt);
		expect(request('renew', 2, 'late').allowed).toBe(false);
		expect(request('record', 2, 'late').allowed).toBe(false);
		expect(jobs.select({ job, owner: 'worker', generation: 2 }).allowed).toBe(true);
		expect(jobs.run(job, (sql) => recordJobResult(sql, job, 'done', 'duplicate'))).toBe('accepted');
		expect(() =>
			jobs.run(job, (sql) => {
				recordJobResult(sql, job, 'new', 'rollback');
				throw new Error('MOCK failed effect');
			})
		).toThrow('MOCK failed effect');
		expect(jobs.run(job, (sql) => recordJobResult(sql, job, 'new', 'commit') ?? 'first')).toBe(
			'first'
		);
		expect(jobs.run(job, (sql) => recordJobResult(sql, job, 'new', 'duplicate'))).toBe('commit');
		expect(fixture.calls).toHaveLength(0);
	} finally {
		db.close();
	}
});

test('MOCK a competing process and Worker cannot both acquire the same generation', async () => {
	const hub = await startHubWorker(options);
	try {
		const { select, lease } = client(hub, 'starts');
		await select('mac', 0);
		const outcomes = await Promise.all([
			lease('acquire', 1, 'A'),
			lease('acquire', 1, 'B', { owner: crypto.randomUUID() }),
			select('worker', 1)
		]);
		expect(outcomes.filter((value) => (value as { allowed: boolean }).allowed)).toHaveLength(1);
		expect(await select('worker', 1)).toMatchObject({ allowed: false, generation: 2 });
	} finally {
		await hub.stop();
	}
});

test('MOCK signed reports use the sender and revocation stops reports and leases', async () => {
	const hub = await startHubWorker(options);
	try {
		const send = (path: string, input: object) =>
			hub.send({ method: 'POST', node: 'primary', secret, path, text: JSON.stringify(input) });
		const sample = { node: 'forged', at: '2026-12-17T00:00:00Z', cpu_count: 4 };
		const report = () => send('/sync/machine', { sample });
		expect(await client(hub, 'starts').select('worker', 0)).toMatchObject({ allowed: true });
		const { select, lease } = client(hub, 'reminders');
		expect(await select('mac', 0)).toMatchObject({ allowed: true });
		expect(await (await report()).json()).toMatchObject({
			ok: true,
			machines: [{ ...sample, node: 'primary' }]
		});
		expect(
			await hub.query("SELECT node, json_extract(sample, '$.node') AS sender FROM start_peers")
		).toEqual([{ node: 'primary', sender: 'primary' }]);
		expect(await lease('acquire', 1, 'before')).toMatchObject({ allowed: true });
		const revoked = await hub.fetch('/admin/revoke', {
			method: 'POST',
			headers: { authorization: 'Bearer ' + importToken },
			body: JSON.stringify({ node: 'primary' })
		});
		expect(revoked.status).toBe(200);
		expect((await report()).status).toBe(401);
		expect(await lease('renew', 2, 'after')).toMatchObject({ error: 'unauthorized' });
	} finally {
		await hub.stop();
	}
});
