import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { watchLaunchRequests } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';

const node = 'daniel-primary-mbp';
const baseTime = 1_800_000_000_000;
const minute = 60_000;

function createRuntime(now: number) {
	const db = new DatabaseSync(':memory:');
	db.exec(trackerRunSchema);
	const runtime = new TrackerNativeRuntimeService(db, { node, role: 'hub', now: () => now });
	return runtime;
}

test('alerts Chief of Staff when an urgent open task sits 15 minutes with no run even if auto-launch is paused', () => {
	const runtime = createRuntime(baseTime);
	const id = 'xpv9zt7tb9';
	runtime.store.appendLocal({
		itemId: id,
		fields: {
			title: 'Harness: main is red by itself',
			kind: 'task',
			status: 'open',
			priority: 'urgent',
			schedule_off: 1,
			schedule_hold: JSON.stringify({
				until: new Date(baseTime + 24 * 60 * minute).toISOString(),
				reason: 'Automatic launch paused by operator'
			})
		}
	});

	const alertsFor = (target: string) =>
		Object.values(readWatchdogAlerts(runtime.store)).filter(({ item_id }) => item_id === target);

	watchLaunchRequests(runtime.store, baseTime + 15 * minute);
	expect(alertsFor(id)).toEqual([]);

	watchLaunchRequests(runtime.store, baseTime + 15 * minute + 1);
	expect(alertsFor(id)).toMatchObject([
		{
			item_id: id,
			kind: 'urgent-launch-queue-stuck',
			reason: expect.stringContaining('15 minutes')
		}
	]);

	// Clears once a live run starts.
	runtime.store.database
		.prepare(
			`INSERT INTO remote_runs (node,id,item_id,state,queued_at,started_at,auto_token)
				VALUES ('harbor-mbp-2',400,?,'running',?,?,NULL)`
		)
		.run(id, baseTime + 16 * minute, baseTime + 16 * minute);
	watchLaunchRequests(runtime.store, baseTime + 16 * minute + 1);
	expect(alertsFor(id)).toEqual([]);
});

test('does not alert for urgent tasks with a future due date or an operator-paused task that already ran', () => {
	const runtime = createRuntime(baseTime);
	const futureId = 'urgentfut1';
	const stoppedId = 'urgentstp1';
	runtime.store.appendLocal({
		itemId: futureId,
		fields: {
			title: 'Future urgent task',
			kind: 'task',
			status: 'open',
			priority: 'urgent',
			due: new Date(baseTime + 60 * minute).toISOString()
		}
	});
	runtime.store.appendLocal({
		itemId: stoppedId,
		fields: {
			title: 'Operator-paused urgent task',
			kind: 'task',
			status: 'open',
			priority: 'urgent',
			schedule_off: 1,
			schedule_hold: JSON.stringify({
				until: new Date(baseTime + 24 * 60 * minute).toISOString(),
				reason: 'Run stopped by operator'
			})
		}
	});
	runtime.store.database
		.prepare(
			`INSERT INTO remote_runs (node,id,item_id,state,queued_at,started_at,auto_token)
				VALUES ('daniel-primary-mbp',401,?,'finished',?,?,NULL)`
		)
		.run(stoppedId, baseTime + minute, baseTime + minute);

	watchLaunchRequests(runtime.store, baseTime + 20 * minute);
	expect(Object.values(readWatchdogAlerts(runtime.store))).toEqual([]);
});
