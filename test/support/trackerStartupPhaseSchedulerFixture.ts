import { DatabaseSync } from 'node:sqlite';
import { vi } from 'vitest';
import { expect } from '../verificationExpect';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { fixturePolicy, primary, sampleId, sampleToken } from './trackerDispatcherFixture';

const signal = new AbortController().signal;
const start = 1_780_000_000_000;

function schedulerFixture() {
	const database = new DatabaseSync(':memory:');
	const clock = { now: start, advance: (ms: number) => void (clock.now += ms) };
	const store = new TrackerPersistenceService(database, primary, { now: () => clock.now });
	const repo = new TrackerDispatchRepository(store, { now: () => clock.now });
	const dispatcher = new TrackerDispatcherService(
		repo,
		fixturePolicy(() => clock.now)
	);
	return { store, database, repo, dispatcher, clock };
}

function queueFixtureItem(store: TrackerPersistenceService) {
	store.appendLocal({
		itemId: sampleId,
		fields: {
			title: 'Fixture',
			kind: 'task',
			status: 'open',
			auto: sampleToken,
			computer: 'mac',
			'note+': 'auto-launch requested on mac'
		}
	});
}

/** A reserved launch whose host never acknowledges startup, ticked to expiry. */
export async function proveStartupStalledReceipt() {
	const { store, database, repo, dispatcher, clock } = schedulerFixture();
	const runner: TrackerDispatchRunner = {
		start: async () => undefined,
		observe: async () => undefined,
		confirmNeverStarted: async () => true
	};
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy: fixturePolicy(() => clock.now),
		runner
	});
	try {
		queueFixtureItem(store);
		await scheduler.tick(signal);
		expect(repo.readSnapshot(sampleId).runs).toMatchObject([
			{
				state: 'queued',
				startup_phase: 'awaiting-evidence',
				failure_reason: null,
				started_at: null
			}
		]);
		expect(store.getMeta('watchdog_alerts')).toBeNull();

		clock.advance(4 * 60_000);
		await scheduler.tick(signal);
		expect(repo.readSnapshot(sampleId).runs).toMatchObject([
			{ state: 'queued', startup_phase: 'startup-stalled' }
		]);
		const warned = store.getMeta('watchdog_alerts') ?? '';
		expect(warned).toContain('startup-not-acknowledged');
		expect(warned).toContain('has not acknowledged startup');
		await scheduler.tick(signal);
		expect(store.getMeta('watchdog_alerts')).toBe(warned);

		clock.advance(2 * 60_000);
		await scheduler.tick(signal);
		const runs = repo.readSnapshot(sampleId).runs;
		expect(runs).toHaveLength(2);
		expect(runs[0]).toMatchObject({
			state: 'finished',
			outcome: 'abandoned',
			startup_phase: 'expired',
			failure_reason:
				'launch expired before startup: no host startup acknowledgment (phase: startup-stalled, waited 6m)'
		});
		expect(runs[1]).toMatchObject({ state: 'queued', attempt: 2, startup_phase: 'queued' });
		const alerts = JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<string, unknown>;
		expect(
			Object.keys(alerts).filter((key) => key.includes('startup-not-acknowledged'))
		).toHaveLength(1);
	} finally {
		database.close();
	}
}

/** A host start that hangs past the dispatch bound still leaves its cause behind. */
export async function proveDispatchTimeoutReceipt() {
	const { store, database, repo, dispatcher } = schedulerFixture();
	const runner: TrackerDispatchRunner = {
		start: () => new Promise(() => undefined),
		observe: async () => undefined
	};
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy: fixturePolicy(() => start),
		runner
	});
	vi.useFakeTimers();
	try {
		queueFixtureItem(store);
		const ticking = scheduler.tick(signal);
		await vi.advanceTimersByTimeAsync(120_000);
		await ticking;
		await vi.advanceTimersByTimeAsync(0);
		const runs = repo.readSnapshot(sampleId).runs;
		expect(runs).toMatchObject([{ state: 'queued', startup_phase: 'startup-failed' }]);
		expect(runs[0]?.failure_reason).toMatch(/timed out/);
	} finally {
		vi.useRealTimers();
		database.close();
	}
}
