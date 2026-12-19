import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerHostLaunchPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import { withTrackerRunUsage } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostLaunchPort';
import { dispatcherFixture, primary, runFixture } from '../../support/trackerDispatcherFixture';

const signal = new AbortController().signal;
const noon = Date.parse('2026-11-25T12:00:00Z');
const itemId = 'live000001';

test('an overdue live run is not priced on every tick, only once it ends', async () => {
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		node: primary,
		role: 'hub',
		now: () => noon
	});
	try {
		runtime.store.appendLocal({
			itemId,
			fields: { title: itemId, kind: 'task', status: 'in_progress' }
		});
		const { run: dispatched } = await runFixture(dispatcherFixture());
		const run = { ...dispatched, item_id: itemId, eta_at: noon - 1 };
		const usage = { input_tokens: 1, output_tokens: 1 };
		const readUsage = vi.fn(async () => usage);
		const driver: TrackerHostLaunchPort = {
			inspect: async () => [],
			start: async () => ({ status: 'pending' }),
			readUsage
		};
		const items = new TrackerItemReadRepository(database);
		const observe = (event: { session: 'live' | 'exited'; exitCode?: number }) =>
			withTrackerRunUsage({ type: 'monitor', ...event }, { driver, run, items }, signal);
		expect(await observe({ session: 'live' })).toEqual({ type: 'monitor', session: 'live' });
		expect(readUsage).not.toHaveBeenCalled();

		// Each of these can end the run, and its receipt needs the final counters.
		expect(await observe({ session: 'exited' })).toMatchObject({ usage });
		expect(await observe({ session: 'live', exitCode: 1 })).toMatchObject({ usage });
		runtime.store.appendLocal({ itemId, fields: { status: 'blocked' } });
		expect(await observe({ session: 'live' })).toMatchObject({ usage });
	} finally {
		database.close();
	}
});

test('slow final counters cannot stall dispatch and parent cancellation still wins', async () => {
	const database = new DatabaseSync(':memory:');
	const { run } = await runFixture(dispatcherFixture());
	const items = new TrackerItemReadRepository(database);
	const scans: AbortSignal[] = [];
	const driver: TrackerHostLaunchPort = {
		inspect: async () => [],
		start: async () => ({ status: 'pending' }),
		readUsage: async (_, scan) => {
			scans.push(scan);
			return new Promise<undefined>(() => {});
		}
	};
	const event = { type: 'monitor', session: 'exited', exitCode: 0 } as const;
	const observe = (parent: AbortSignal) =>
		withTrackerRunUsage(event, { driver, run, items }, parent);
	vi.useFakeTimers();
	try {
		const finished = vi.fn();
		const polling = observe(signal).then(finished);
		await vi.advanceTimersByTimeAsync(5000);
		expect(finished).toHaveBeenCalledWith(event);
		await polling;
		expect(scans[0]?.aborted).toBe(true);
		const stop = new AbortController();
		const pending = observe(stop.signal);
		stop.abort();
		await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
		expect(scans[1]?.aborted).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
	} finally {
		vi.useRealTimers();
		database.close();
	}
});
