import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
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

test('a launch that hangs the tick is tried after the others on the next tick', async () => {
	let hang = true;
	const { dispatcher, scheduler, start, log } = queue(() => null);
	const record = dispatcher.record.bind(dispatcher);
	vi.spyOn(dispatcher, 'record').mockImplementation((...input) =>
		hang && input[0] === bad ? new Promise(() => {}) : record(...input)
	);
	vi.useFakeTimers();
	const hung = scheduler.tick(signal).catch((error: Error) => error.message);
	await vi.advanceTimersByTimeAsync(120_000);
	expect(await hung).toBe('dispatch tick timed out');
	expect(log).toHaveBeenCalledWith(
		`tracker: dispatch tick timed out while dispatching item ${bad}`
	);
	expect(log).toHaveBeenCalledWith(
		'tracker: dispatch tick phases: refresh 0.0 s, legacy 0.0 s, reconcile 0.0 s, redos 0.0 s, queue still running after 120.0 s'
	);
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

test('one run the host is slow to observe is skipped without timing out the tick', async () => {
	let slow = false;
	const observed: string[] = [];
	const { scheduler, start, log } = queue(() => null, {
		observe: async (run, _key, runSignal) => {
			observed.push(run.item_id);
			if (!slow || run.item_id !== bad) return undefined;
			return new Promise((_, reject) =>
				runSignal.addEventListener('abort', () => reject(runSignal.reason))
			);
		}
	});
	await scheduler.tick(signal);
	slow = true;
	observed.length = 0;
	vi.useFakeTimers();
	const tick = scheduler.tick(signal).then(
		() => 'completed',
		(error: Error) => error.message
	);
	await vi.advanceTimersByTimeAsync(20_000);
	expect(await Promise.race([tick, Promise.resolve('still running')])).toBe('completed');
	expect(observed).toEqual([bad]);
	expect(start.mock.calls.map(([reservation]) => reservation.run.item_id)).toEqual([bad, good]);
	expect(scheduler.runnerStatus()).toMatchObject({
		last_error: null,
		waiting: { [bad]: expect.stringContaining('host observation took longer than') }
	});
	expect(log).not.toHaveBeenCalledWith(expect.stringContaining('dispatch tick timed out'));
});
