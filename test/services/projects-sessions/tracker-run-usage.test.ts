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
