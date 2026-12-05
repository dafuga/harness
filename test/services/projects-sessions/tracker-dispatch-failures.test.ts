import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerDispatchFailures } from '../../../src/services/projects-sessions/trackerDispatchFailures';
import {
	reconcileLegacyRuns,
	reconcileManagedRuns
} from '../../../src/services/projects-sessions/trackerDispatchObservations';
import { trackerFailureCause } from '../../../src/utils/projects-sessions/trackerFailureCause';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';

const now = () => 1780000000000;
const signal = new AbortController().signal;
const bad = 'aaa0000001';
const good = 'bbb0000002';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function queue(admit: (id: string) => string | null, runner: Partial<TrackerDispatchRunner> = {}) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, primary, { now });
	const repo = new TrackerDispatchRepository(store);
	const policy = fixturePolicy(now, { admit: (item) => admit(item.id ?? '') });
	const dispatcher = new TrackerDispatcherService(repo, policy);
	for (const itemId of [bad, good])
		store.appendLocal({
			itemId,
			fields: { title: 'Fixture', kind: 'task', status: 'open', auto: itemId, computer: 'mac' }
		});
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ key }) => ({
		type: 'session',
		session: { key, id: 'live', startedAt: now(), state: 'live' }
	}));
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy,
		runner: { start, observe: async () => undefined, ...runner }
	});
	return {
		database,
		store,
		repo,
		dispatcher,
		scheduler,
		start,
		log: vi.spyOn(console, 'error').mockImplementation(() => {})
	};
}

test('a launch that throws is named, logged once, and does not block the launch behind it', async () => {
	const { repo, scheduler, start, log } = queue((id) => {
		if (id === bad) throw new TypeError('route table is broken');
		return null;
	});
	await scheduler.tick(signal);
	expect(start.mock.calls.map(([reservation]) => reservation.run.item_id)).toEqual([good]);
	expect(repo.readSnapshot(bad).runs).toEqual([]);
	await scheduler.tick(signal);
	expect(scheduler.runnerStatus()).toMatchObject({
		last_error: null,
		waiting: { [bad]: 'launch failed: TypeError: route table is broken' }
	});
	expect(log.mock.calls).toEqual([
		[`tracker: dispatch of item ${bad} failed: TypeError: route table is broken`]
	]);
});

test('a run the host cannot observe leaves the rest of the tick working', async () => {
	let broken = false;
	const { repo, scheduler, start } = queue(() => null, {
		observe: async (run) => {
			if (broken && run.item_id === bad) throw new Error('pane receipt unreadable');
			return undefined;
		}
	});
	await scheduler.tick(signal);
	broken = true;
	await scheduler.tick(signal);
	expect(start).toHaveBeenCalledTimes(2);
	expect(repo.readSnapshot(good).runs).toMatchObject([{ state: 'running' }]);
});

test('a launch that hangs times out at 40s per item and lets healthy launches proceed in the same tick', async () => {
	let hang = true;
	const { repo, dispatcher, scheduler, start, log } = queue(() => null);
	const record = dispatcher.record.bind(dispatcher);
	vi.spyOn(dispatcher, 'record').mockImplementation((...input) =>
		hang && input[0] === bad ? new Promise(() => {}) : record(...input)
	);
	vi.useFakeTimers();
	const tick = scheduler.tick(signal).catch((error: Error) => error);
	await vi.advanceTimersByTimeAsync(40_000);
	expect(await Promise.race([tick, Promise.resolve('tick pending')])).toBeUndefined();
	expect(log).toHaveBeenCalledWith(expect.stringContaining(`dispatch of item ${bad} failed`));
	expect(start.mock.calls.map(([reservation]) => reservation.run.item_id)).toEqual([bad, good]);
	expect(repo.readSnapshot(good).runs).toMatchObject([{ state: 'running' }]);
	expect(scheduler.runnerStatus().waiting[bad]).toMatch(/timed out/);
	hang = false;
	await scheduler.tick(signal);
	expect(start.mock.calls.map(([reservation]) => reservation.run.item_id)).toEqual([bad, good]);
});

test('a tick that fails as a whole reports why', async () => {
	const { scheduler } = queue(() => null, {
		refresh: async () => {
			throw new Error('Tracker tmux pane inventory failed');
		}
	});
	await expect(scheduler.tick(signal)).rejects.toThrow('inventory failed');
	expect(scheduler.runnerStatus().last_error).toBe(
		'dispatch tick failed: Error: Tracker tmux pane inventory failed'
	);
});

test('a logged cause is one bounded line with credentials removed', () => {
	const token = `ghp_${'a1'.repeat(18)}`;
	const cause = trackerFailureCause(
		new Error(`first\nsecond ${token} ${'x'.repeat(600)}`, { cause: new TypeError('socket') })
	);
	expect(cause).toHaveLength(300);
	expect(cause).toMatch(/^Error: first second \[redacted\] x+$/);
	expect(trackerFailureCause(new Error('outer', { cause: new TypeError('socket') }))).toBe(
		'Error: outer; caused by TypeError: socket'
	);
});

test('a hung observation times out per attempt at 40s, aborts its lifetime, and rolls back', async () => {
	const host = Promise.withResolvers<undefined>();
	let staleSignal: AbortSignal | undefined;
	const { database, repo, dispatcher, scheduler, start } = queue((id) =>
		id === good ? 'fixture waiting' : null
	);
	try {
		await scheduler.tick(signal);
		expect(repo.readSnapshot(bad).runs).toMatchObject([{ state: 'running' }]);
		vi.useFakeTimers();
		const waits = new Map<string, { token: string; reason: string }>();
		const rollback = vi.fn(() => repo.rollbackInterruptedWrite());
		const failures = new TrackerDispatchFailures(() => {}, rollback);
		const ctx = {
			repository: repo,
			dispatcher,
			options: {
				policy: fixturePolicy(now),
				runner: {
					start,
					observe: async (run: { item_id: string }, _key: unknown, lifetime: AbortSignal) => {
						if (run.item_id !== bad) return undefined;
						staleSignal = lifetime;
						database.exec("BEGIN IMMEDIATE; UPDATE items SET title = 'uncommitted'");
						return host.promise;
					}
				}
			},
			waits,
			failures
		};
		const reconciling = reconcileManagedRuns(ctx, signal).catch((error: Error) => error);
		await vi.advanceTimersByTimeAsync(40_000);
		expect(await Promise.race([reconciling, Promise.resolve('tick pending')])).toEqual([]);
		expect(staleSignal?.aborted).toBe(true);
		expect(rollback).toHaveBeenCalled();
		expect(database.isTransaction).toBe(false);
		expect(failures.isHung(bad)).toBe(true);
		expect(waits.get(bad)?.reason).toMatch(/timed out/);
		host.resolve(undefined);
	} finally {
		host.resolve(undefined);
		database.close();
	}
});

test('reconcileLegacyRuns isolates per-run startup probe timeouts', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(database, primary, { now });
		for (const itemId of [bad, good])
			store.appendLocal({ itemId, fields: { title: 'Fixture', kind: 'task', status: 'open' } });
		const repo = new TrackerDispatchRepository(store);
		const queuedAt = now() - 600_000;
		database.exec(
			`INSERT INTO runs (item_id, auto_token, attempt, rung, cli, model, state, queued_at)
			 VALUES ('${bad}', 't1', 1, 'sol', 'codex', 'fixture', 'queued', ${queuedAt}),
			        ('${good}', 't2', 1, 'sol', 'codex', 'fixture', 'queued', ${queuedAt})`
		);
		const waits = new Map<string, { token: string; reason: string }>();
		const failures = new TrackerDispatchFailures(
			() => {},
			() => {}
		);
		vi.useFakeTimers();
		const reconciling = reconcileLegacyRuns(
			repo,
			{
				runner: {
					start: async () => undefined,
					observe: async () => undefined,
					confirmLegacyNeverStarted: async (run: { item_id: string }, lifetime: AbortSignal) => {
						if (run.item_id === bad) return new Promise(() => {});
						return !lifetime.aborted;
					}
				},
				waits,
				failures
			} as never,
			signal
		);
		await vi.advanceTimersByTimeAsync(40_000);
		expect(await Promise.race([reconciling, Promise.resolve('tick pending')])).toBeUndefined();
		expect(repo.readSnapshot(good).runs[0]?.state).toBe('finished');
		expect(failures.isHung(bad)).toBe(true);
	} finally {
		database.close();
	}
});
