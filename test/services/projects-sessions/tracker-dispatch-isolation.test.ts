import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	boundedDispatch,
	TrackerDispatchFailures
} from '../../../src/services/projects-sessions/trackerDispatchFailures';
import { reconcileManagedRuns } from '../../../src/services/projects-sessions/trackerDispatchObservations';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';

const now = () => 1780000000000;
const signal = new AbortController().signal;
const bad = 'aaa0000001';
const good = 'bbb0000002';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function observationFixture() {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, primary, { now });
	const repo = new TrackerDispatchRepository(store);
	const policy = fixturePolicy(now, { admit: (item) => (item.id === good ? 'wait' : null) });
	const dispatcher = new TrackerDispatcherService(repo, policy);
	for (const itemId of [bad, good])
		store.appendLocal({
			itemId,
			fields: { title: 'Fixture', kind: 'task', status: 'open', auto: itemId, computer: 'mac' }
		});
	const start = vi.fn(async ({ key }: { key: string }) => ({
		type: 'session' as const,
		session: { key, id: 'live', tmux: 'auto-aaa000-r1', startedAt: now(), state: 'live' as const }
	}));
	const confirmNeverStarted = vi.fn(async () => false);
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy,
		runner: { start, confirmNeverStarted, observe: async () => undefined }
	});
	return { database, repo, dispatcher, scheduler, start, confirmNeverStarted };
}

test('a hung observation times out per attempt at 40s, aborts its lifetime, and rolls back', async () => {
	const host = Promise.withResolvers<undefined>();
	let staleSignal: AbortSignal | undefined;
	const { database, repo, dispatcher, scheduler, start, confirmNeverStarted } =
		observationFixture();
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
		expect(confirmNeverStarted).not.toHaveBeenCalled();
		await scheduler.tick(signal);
		expect(repo.readSnapshot(bad).runs[0].state).toBe('running');
		confirmNeverStarted.mockResolvedValue(true);
		await scheduler.tick(signal);
		expect(repo.readSnapshot(bad).runs[0]).toMatchObject({
			state: 'finished',
			outcome: 'abandoned'
		});
	} finally {
		host.resolve(undefined);
		database.close();
	}
});

test('scheduler.tick isolates legacy probe timeouts at 40s and boundedDispatch swallows late rejections', async () => {
	const database = new DatabaseSync(':memory:');
	const deferred = Promise.withResolvers<void>();
	const unhandled: unknown[] = [];
	const onUnhandled = (reason: unknown) => unhandled.push(reason);
	process.on('unhandledRejection', onUnhandled);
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
		const policy = fixturePolicy(now);
		const scheduler = new TrackerDispatchSchedulerService(
			repo,
			new TrackerDispatcherService(repo, policy),
			{
				policy,
				runner: {
					start: async () => undefined,
					observe: async () => undefined,
					confirmLegacyNeverStarted: async (run, lifetime) => {
						if (run.item_id === bad) return new Promise(() => {});
						return !lifetime.aborted;
					}
				}
			}
		);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.useFakeTimers();
		const ticking = scheduler.tick(signal);
		await vi.advanceTimersByTimeAsync(40_000);
		expect(await Promise.race([ticking, Promise.resolve('tick pending')])).toBeUndefined();
		expect(repo.readSnapshot(good).runs[0]?.state).toBe('finished');

		const late = boundedDispatch(signal, () => deferred.promise, {
			ms: 100,
			message: 'late timeout'
		});
		const caught = late.completed.catch((error: Error) => error.message);
		await vi.advanceTimersByTimeAsync(100);
		expect(await caught).toBe('late timeout');
		deferred.reject(new Error('late rejection'));
		await Promise.resolve();
		await Promise.resolve();
		expect(unhandled).toEqual([]);
	} finally {
		process.off('unhandledRejection', onUnhandled);
		database.close();
	}
});
