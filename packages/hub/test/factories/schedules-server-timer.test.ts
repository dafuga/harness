import { ensureChiefSchema } from '../../../tracker-hub/src/lib/projects-sessions/chief/chiefAlertsSchema';
import { productionTimerSinks } from '../../../tracker-hub/src/lib/projects-sessions/timers/productionTimerSinks';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi, onTestFinished } from 'vitest';
import { createSchedulesTimer } from '../../src/lib/factories/SchedulesServerFactory.timer';
import { TrackerJobFenceStore } from '../../../tracker-hub/src/lib/projects-sessions/timers/timerFence';
import { initializeTimerTables } from '../../../tracker-hub/src/lib/projects-sessions/timers/timerSchema';
import type {
	TimerItem,
	TimerStorePort
} from '../../../tracker-hub/src/lib/projects-sessions/timers/timers.types';

const now = Date.parse('2026-03-29T08:01:00Z');
const due = '2026-03-27T09:00:00Z';
function fixture(items: TimerItem[]) {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const sql = {
		exec(query: string, ...args: string[]) {
			if (!args.length && query.includes('CREATE TABLE')) return db.exec(query);
			const rows = db.prepare(query).all(...args);
			return { toArray: () => rows };
		}
	};
	const storage = {
		sql,
		transactionSync: (fn: () => unknown) => fn()
	} as unknown as DurableObjectStorage;
	initializeTimerTables(storage);
	const store: TimerStorePort = {
		node: 'worker',
		dbId: 'db',
		maxSeq: () => 0,
		listItems: vi.fn(() => items),
		getItem: (id) => items.find((item) => item.id === id),
		applyOps: vi.fn(() => 1)
	};
	const fence = new TrackerJobFenceStore(storage, {
		dbId: () => store.dbId,
		maxSeq: store.maxSeq,
		now: () => now
	});
	ensureChiefSchema(storage);
	const sinks = productionTimerSinks(storage, { TRACKER_HUB: {} as DurableObjectNamespace });
	const deliver = vi.spyOn(sinks.reminders, 'deliver');
	const enqueueRunIntent = vi.spyOn(sinks.process, 'enqueueRunIntent');
	const binding = {
		ownerId: 'owner',
		dbId: 'db',
		store,
		storage,
		fence,
		sinks
	};
	return { db, binding, deliver, enqueueRunIntent, tick: createSchedulesTimer(binding) };
}

test('requires the account, database and each worker fence before reading schedules', async () => {
	const { binding, tick, db } = fixture([]);
	await expect(tick('foreign', now, 0)).rejects.toThrow('scope');
	await expect(
		createSchedulesTimer({ ...binding, dbId: 'other' })('owner', now, 0)
	).rejects.toThrow('scope');
	db.exec("INSERT INTO job_fences VALUES ('reminders','worker',1,'mac'," + (now + 60000) + ')');
	expect(await tick('owner', now, 0)).toMatchObject({
		recurring: { ran: false },
		reminders: { ran: false }
	});
	expect(binding.store.listItems).not.toHaveBeenCalled();
});

test('collapses missed Lisbon runs across DST, separates sends and starts, and fences replay', async () => {
	const { tick, binding, db, enqueueRunIntent, deliver } = fixture([
		{ id: 'job', clocks: {}, state: { every: '0 9 * * *', every_tz: 'Europe/Lisbon', due } },
		{ id: 'late', clocks: {}, state: { remind_at: due } },
		{ id: 'future', clocks: {}, state: { remind_at: new Date(now + 60000).toISOString() } },
		{
			id: 'held',
			clocks: {},
			state: { remind_at: due, snoozed_until: new Date(now + 60000).toISOString() }
		},
		{ id: 'done', clocks: {}, state: { remind_at: due, status: 'done' } }
	]);
	db.exec(
		"INSERT INTO job_fences(job,owner_role,generation) VALUES ('recurring','worker',1),('reminders','worker',2)"
	);
	const first = tick('owner', now, 2);
	expect(await tick('owner', now, 2)).toBeNull();
	expect(await first).toMatchObject({
		recurring: { effects: 1 },
		reminders: { effects: 1, nextAt: now + 60000 }
	});
	expect(enqueueRunIntent).toHaveBeenCalledWith(
		expect.objectContaining({
			itemId: 'job',
			timeZone: 'Europe/Lisbon',
			every: '0 9 * * *',
			occurrence: '2026-03-29T08:00:00Z',
			nextDue: '2026-03-30T08:00:00Z',
			missed: [due, '2026-03-28T09:00:00Z']
		})
	);
	expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'late', remindAt: due }));
	expect(await createSchedulesTimer(binding)('owner', now, 2)).toMatchObject({
		recurring: { effects: 0 },
		reminders: { effects: 0 }
	});
	expect(deliver).toHaveBeenCalledTimes(1);
	expect(enqueueRunIntent).toHaveBeenCalledTimes(1);
	expect(db.prepare('SELECT item_id FROM chief_inbox ORDER BY item_id').all()).toEqual([
		{ item_id: 'job' },
		{ item_id: 'late' }
	]);
	expect(binding.store.applyOps).toHaveBeenCalledTimes(1);
});

test('rejects invalid clocks and runs only the job whose worker fence is held', async () => {
	const { tick, binding, db, enqueueRunIntent, deliver } = fixture([
		{ id: 'job', clocks: {}, state: { every: '0 9 * * *', every_tz: 'Europe/Lisbon', due } },
		{ id: 'late', clocks: {}, state: { remind_at: due } }
	]);
	await expect(tick('owner', Number.NaN, 0)).rejects.toThrow('clock');
	await expect(tick('owner', now, -1)).rejects.toThrow('clock');
	await expect(tick('owner', now + 0.5, 0)).rejects.toThrow('clock');
	expect(binding.store.listItems).not.toHaveBeenCalled();

	db.exec(
		"INSERT INTO job_fences(job,owner_role,generation) VALUES ('reminders','worker',1); INSERT INTO job_fences VALUES ('recurring','worker',1,'mac'," +
			(now + 60000) +
			')'
	);
	expect(await tick('owner', now, 0)).toMatchObject({
		recurring: { ran: false },
		reminders: { ran: true, effects: 1 }
	});
	expect(enqueueRunIntent).not.toHaveBeenCalled();
	expect(deliver).toHaveBeenCalledTimes(1);
});
