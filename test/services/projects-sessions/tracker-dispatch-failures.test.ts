import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerFailureCause } from '../../../src/utils/projects-sessions/trackerFailureCause';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';

const now = () => 1780000000000;
const signal = new AbortController().signal;
const bad = 'aaa0000001';
const good = 'bbb0000002';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

function queue(
	admit: (id: string) => string | null,
	runner: Partial<TrackerDispatchRunner> = {},
	node = primary
) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, node, { now });
	const repo = new TrackerDispatchRepository(store);
	const policy = fixturePolicy(now, { node, admit: (item) => admit(item.id ?? '') });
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

test('a cancelled start failure releases the other host once the owner confirms absence', async () => {
	const failure = 'Tracker host command did not complete';
	const confirmNeverStarted = vi.fn().mockResolvedValue(false);
	const owner = queue(() => null, { confirmNeverStarted });
	const peer = queue(() => null, {}, secondary);
	const sourceRuns = new TrackerRunReadRepository(owner.database, primary);
	const peerRuns = new TrackerRunReadRepository(peer.database, secondary);
	const syncRuns = () => peerRuns.importRemote(primary, sourceRuns.exportLocal());
	owner.start.mockResolvedValueOnce({ type: 'startup-failed', pending: true, reason: failure });
	try {
		await owner.scheduler.tick(signal);
		await owner.scheduler.tick(signal);
		expect(confirmNeverStarted).not.toHaveBeenCalled();
		expect(owner.repo.readSnapshot(bad).runs).toMatchObject([
			{ state: 'queued', failure_reason: failure, started_at: null }
		]);
		owner.store.appendLocal({ itemId: bad, fields: { auto: null } });
		peer.store.appendLocal({
			itemId: bad,
			fields: { auto: 'peer-retry', launch_target: secondary, computer: secondary }
		});
		syncRuns();
		await owner.scheduler.tick(signal);
		await peer.scheduler.tick(signal);
		expect(peer.start).not.toHaveBeenCalled();
		expect(peer.scheduler.runnerStatus().waiting[bad]).toBe('item already has an open session');

		confirmNeverStarted.mockResolvedValue(true);
		await owner.scheduler.tick(signal);
		const cancelled = sourceRuns.list({ itemId: bad });
		expect.soft(cancelled).toMatchObject([
			{
				state: 'finished',
				outcome: 'abandoned',
				failure_reason: 'launch cancelled before startup'
			}
		]);
		syncRuns();
		await peer.scheduler.tick(signal);
		expect(peer.start).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({ run: expect.objectContaining({ item_id: bad, node: secondary }) }),
			expect.any(AbortSignal),
			expect.any(String)
		);
	} finally {
		owner.database.close();
		peer.database.close();
	}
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
