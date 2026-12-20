import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test, vi } from 'vitest';
import { TrackerRecurringRepository } from '../../../src/repositories/projects-sessions/TrackerRecurringRepository';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerRecurringService } from '../../../src/services/projects-sessions/TrackerRecurringService';
import { measureWorkload } from '../../support/measureWorkload';
import { expect } from '../../verificationExpect';

const id = 'fixture001';
const epoch = Date.parse('2026-11-21T10:00:00Z');
const hour = 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const unit = 'service.projects-sessions-tracker-recurring';

function fixture() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	let at = epoch;
	const now = () => at;
	const store = new TrackerPersistenceService(db, 'fixture-hub', { now });
	store.appendLocal({
		itemId: id,
		fields: { title: 'Recurring fixture', status: 'open', kind: 'recurring', every: '@hourly' }
	});
	return {
		db,
		store,
		now,
		advance: (ms: number) => {
			at += ms;
		}
	};
}

test('commits catch-up history with a recoverable stable wake after a queue failure', () =>
	measureWorkload(unit, 'wake-recovery', proveWakeRecovery));

async function proveWakeRecovery() {
	const { db, store, now, advance } = fixture();
	const repo = new TrackerRecurringRepository(store);
	const signal = new AbortController().signal;
	const enqueue = vi.fn().mockImplementationOnce(() => {
		throw new Error('fixture outbox failure');
	});
	await new TrackerRecurringService(repo, { now, enqueue }).tick(signal);
	advance(3 * hour);
	const service = new TrackerRecurringService(repo, { now, enqueue });
	await expect(service.tick(signal)).rejects.toThrow('fixture outbox failure');
	expect(() => repo.assertLegacyRollbackSafe()).toThrow(
		'Tracker rollback blocked by recurring work'
	);
	expect(repo.history(id)).toMatchObject([
		{ occurrence: iso(epoch + 3 * hour), status: 'pending', fired_at: iso(now()) },
		{ occurrence: iso(epoch + 2 * hour), status: 'missed', fired_at: null },
		{ occurrence: iso(epoch + hour), status: 'missed', fired_at: null }
	]);
	const highWater = store.maxSeq();
	await new TrackerRecurringService(new TrackerRecurringRepository(store), { now, enqueue }).tick(
		signal
	);
	expect(enqueue.mock.calls[0]).toEqual(enqueue.mock.calls[1]);
	expect(enqueue.mock.calls[1][0]).toMatchObject({
		key: `recurring_due|${id}|${iso(now())}`,
		payload: { next_due: iso(now() + hour), missed: [iso(now() - 2 * hour), iso(now() - hour)] }
	});
	expect(db.prepare('SELECT due, occurrence FROM items WHERE id = ?').get(id)).toEqual({
		due: iso(now() + hour),
		occurrence: iso(now())
	});
	expect(store.maxSeq()).toBe(highWater);
	expect(() => repo.assertLegacyRollbackSafe()).not.toThrow();
}

test('adopts a job result after losing the reply and wakes the owner once', () =>
	measureWorkload(unit, 'job-receipt', proveJobReceipt));

async function proveJobReceipt() {
	const { db, store, now, advance } = fixture();
	const repo = new TrackerRecurringRepository(store);
	const enqueue = vi.fn();
	const receipt = {
		code: 10,
		timedOut: false,
		output: 'Authorization: Bearer fixture.old-token\nfixture finding Bearer fixture.last-token'
	};
	const start = vi.fn().mockRejectedValue(new Error('fixture lost job reply'));
	const observe = vi.fn().mockResolvedValue(receipt);
	const jobs = { start, observe };
	const signal = new AbortController().signal;
	db.prepare('INSERT INTO box_jobs (item_id, cmd, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
		id,
		'fixture descriptor',
		now(),
		now()
	);
	await new TrackerRecurringService(repo, { now, enqueue, jobs }).tick(signal);
	advance(hour);
	await expect(
		new TrackerRecurringService(repo, { now, enqueue, jobs }).tick(signal)
	).rejects.toThrow('fixture lost job reply');
	expect(repo.jobStatus()).toEqual({ jobs: 1, running: [id], queued: 0 });
	const restarted = new TrackerRecurringService(new TrackerRecurringRepository(store), {
		now,
		enqueue,
		jobs
	});
	await restarted.tick(signal);
	await restarted.tick(signal);
	expect(start).toHaveBeenCalledTimes(1);
	expect(observe).toHaveBeenCalledWith(start.mock.calls[0][0], signal);
	expect(enqueue).toHaveBeenCalledTimes(1);
	expect(enqueue.mock.calls[0][0]).toMatchObject({
		key: `recurring_due|${id}|${iso(now())}`,
		payload: {
			box_job: { exit_code: 10, timed_out: false, status: 'finding' },
			finding: 'Authorization: [redacted]\nfixture finding Bearer [redacted]'
		}
	});
	expect(repo.history(id)).toMatchObject([
		{ status: 'done', by: 'box-job', note: 'box job: finding: fixture finding Bearer [redacted]' }
	]);
	expect(repo.jobStatus()).toEqual({ jobs: 1, running: [], queued: 0 });
}

test('a permanent pause suppresses due jobs until the schedule resumes', async () => {
	const { store, now, advance } = fixture();
	const repo = new TrackerRecurringRepository(store);
	const enqueue = vi.fn();
	const service = new TrackerRecurringService(repo, { now, enqueue });
	const signal = new AbortController().signal;
	await service.tick(signal);
	store.appendLocal({ itemId: id, fields: { schedule_never: '1', schedule_off: 1 } });
	advance(hour);
	await service.tick(signal);
	expect(enqueue).not.toHaveBeenCalled();
	store.appendLocal({ itemId: id, fields: { schedule_never: '0', schedule_off: 0 } });
	await service.tick(signal);
	expect(enqueue).toHaveBeenCalledTimes(1);
});

test('schedule taps bind to the exact open job and cannot replay or change its command', async () => {
	const { db, store, now, advance } = fixture();
	const items = new TrackerItemReadRepository(db, now);
	const api = new TrackerLocalApiService(store, items, { now });
	const post = async (verb: string, version = items.getStored(id).updated_at) => {
		advance(1000);
		return api.handle(
			new Request('http://127.0.0.1:7700/items/' + id + '/' + verb, {
				method: 'POST',
				body: JSON.stringify({ expected_updated_at: version, every: '@daily' })
			})
		);
	};
	const original = items.getStored(id).updated_at;
	expect((await post('job-pause')).status).toBe(200);
	expect(items.getStored(id).schedule_off).toBe(true);
	expect((await post('job-resume', original)).status).toBe(409);
	expect((await post('job-run')).status).toBe(409);
	expect((await post('job-resume')).status).toBe(200);
	expect((await post('job-run')).status).toBe(200);
	expect(items.getStored(id)).toMatchObject({ due: iso(now()), every: '@hourly' });
	store.appendLocal({ itemId: id, fields: { kind: 'reminder' } });
	expect((await post('job-run')).status).toBe(409);
});

test('editing and cancelling a reminder preserves other work and refuses a stale version', async () => {
	const { db, store, now, advance } = fixture();
	const items = new TrackerItemReadRepository(db, now);
	const api = new TrackerLocalApiService(store, items, { now });
	const edit = (verb: string, version = items.getStored(id).updated_at) => {
		advance(1000);
		return api.handle(
			new Request('http://127.0.0.1:7700/items/' + id + '/' + verb, {
				method: 'POST',
				body: JSON.stringify({
					expected_updated_at: version,
					title: 'Travel plans',
					remind_at: iso(epoch + hour),
					agent: 'unexpected',
					auto: true
				})
			})
		);
	};
	expect((await edit('reminder-edit')).status).toBe(409);
	store.appendLocal({
		itemId: id,
		fields: { kind: 'reminder', agent: 'personal', remind_at: iso(epoch + 2 * hour) }
	});
	const original = items.getStored(id).updated_at;
	expect((await edit('reminder-edit')).status).toBe(200);
	expect(items.getStored(id)).toMatchObject({
		kind: 'reminder',
		title: 'Travel plans',
		remind_at: iso(epoch + hour),
		agent: 'personal',
		auto: null,
		every: '@hourly'
	});
	expect((await edit('reminder-cancel', original)).status).toBe(409);
	expect((await edit('reminder-cancel')).status).toBe(200);
	expect(items.getStored(id)).toMatchObject({ status: 'ignored', remind_at: null });
});
