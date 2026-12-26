import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { watchLaunchRequests } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';

const host = 'daniel-primary-mbp';
const baseTime = 1_800_000_000_000;
const minute = 60_000;
const day = 86_400_000;

function manualRuntime() {
	const db = new DatabaseSync(':memory:');
	db.exec(trackerRunSchema);
	return new TrackerNativeRuntimeService(db, { node: host, role: 'hub', now: () => baseTime });
}

function manualLaunch(id: string, held: boolean) {
	return {
		title: 'Old open Harness PRs, group A: tests and tools',
		kind: 'task',
		status: 'open',
		auto: `tok-${id}`,
		launch_source: 'manual',
		launch_target: host,
		'note+': `auto-launch requested on ${host}`,
		...(held && { schedule_off: 1, schedule_hold_reason: 'Run stopped by operator' })
	};
}

test('replay #832/#836: a manual launch after an operator stop explains the hold instead of looking missing', () => {
	const runtime = manualRuntime();
	const id = 'bwxg35e8h5';
	runtime.store.appendLocal({ itemId: id, fields: manualLaunch(id, true) });
	const alertsFor = () =>
		Object.values(readWatchdogAlerts(runtime.store)).filter(({ item_id }) => item_id === id);

	watchLaunchRequests(runtime.store, baseTime + 5 * minute);
	expect(alertsFor()).toMatchObject([
		{
			item_id: id,
			kind: 'launch-without-run',
			host,
			reason: expect.stringContaining('Run stopped by operator')
		}
	]);
	expect(alertsFor()[0].reason).toContain(`no run on ${host}`);
	expect(alertsFor()[0].reason).toContain(new Date(baseTime + day).toISOString());

	// The explanation clears once a run actually starts.
	runtime.store.database
		.prepare(
			`INSERT INTO remote_runs (node,id,item_id,state,queued_at,started_at,auto_token)
				VALUES (?,501,?,'running',?,?,?)`
		)
		.run(host, id, baseTime + 6 * minute, baseTime + 6 * minute, `tok-${id}`);
	watchLaunchRequests(runtime.store, baseTime + 6 * minute + 1);
	expect(alertsFor()).toEqual([]);
});

test('a genuinely missing manual run without a hold still alerts plainly, and an expired hold drops the detail', () => {
	const runtime = manualRuntime();
	runtime.store.appendLocal({
		itemId: 'plainmanual1',
		fields: manualLaunch('plainmanual1', false)
	});
	runtime.store.appendLocal({ itemId: 'expiredhold1', fields: manualLaunch('expiredhold1', true) });
	watchLaunchRequests(runtime.store, baseTime + day + 5 * minute);
	const alerts = Object.values(readWatchdogAlerts(runtime.store));
	expect(alerts).toHaveLength(2);
	for (const alert of alerts) expect(alert.reason).not.toContain('Run stopped by operator');
	expect(alerts.map(({ item_id }) => item_id).sort()).toEqual(['expiredhold1', 'plainmanual1']);
});

function blockedStore() {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, host, { now: () => baseTime });
	ensureTrackerRunSchema(db);
	return store;
}

const batchReason =
	'waiting on GitHub CI queue (#3093/#3068/#3040), Mac CoS #3083 approval, and 70v4h3swpm/70hn3jspj6 claims';

test('a blocked PR batch without per-dependency owner and recheck alerts its owner once', () => {
	const store = blockedStore();
	store.appendLocal({
		itemId: 'bwxg35e8h5',
		fields: {
			title: 'Old open Harness PRs, group A: tests and tools',
			kind: 'task',
			status: 'blocked',
			blocked_reason: batchReason,
			owner: 'Chief of Staff',
			computer: host
		}
	});
	sweepDependencyWaits(store, baseTime);
	sweepDependencyWaits(store, baseTime + minute);
	const alerts = Object.values(readWatchdogAlerts(store)).filter(
		({ item_id, kind }) => item_id === 'bwxg35e8h5' && kind === dependencyWaitAlertKind
	);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Owner: Chief of Staff');
	expect(alerts[0].reason).toContain('--owner <name> --recheck <ISO>');
	expect(alerts[0].reason).toContain('one cleared dependency releases its work');
});

test('a blocked PR batch with a resolved stale upstream does not ping-pong duplicate ops across sweeps', () => {
	const store = blockedStore();
	store.appendLocal({
		itemId: 'upstrm9999',
		fields: { title: 'Upstream task', kind: 'task', status: 'blocked', computer: host }
	});
	store.appendLocal({
		itemId: 'batch00001',
		fields: {
			title: 'Blocked batch with resolved upstream',
			kind: 'task',
			status: 'blocked',
			blocked_recheck_at: new Date(baseTime - minute).toISOString(),
			blocked_reason: 'waiting on upstrm9999, #3093/#3068, and other12345',
			owner: 'Chief of Staff',
			computer: host
		}
	});
	const afterGrace = baseTime + day;
	sweepDependencyWaits(store, afterGrace);
	const seqAfterFirstSweep = store.maxSeq();
	sweepDependencyWaits(store, afterGrace + 5_000);
	sweepDependencyWaits(store, afterGrace + 10_000);
	expect(store.maxSeq()).toBe(seqAfterFirstSweep);
});

test('one cleared structured dependency releases only its own item while the other stays blocked', () => {
	const store = blockedStore();
	const seed = (id: string, fields: Record<string, unknown>) =>
		store.appendLocal({
			itemId: id,
			fields: { title: id, kind: 'task', computer: host, ...fields }
		});
	seed('upstrm001', { status: 'done' });
	seed('upstrm002', { status: 'open' });
	const wait = (on: string) => ({
		status: 'blocked',
		blocked_reason: `waiting on ${on}`,
		blocked_on: on,
		blocked_owner: 'Chief of Staff',
		blocked_recheck_at: new Date(baseTime + day).toISOString()
	});
	seed('downstrm1', wait('upstrm001'));
	seed('downstrm2', wait('upstrm002'));
	sweepDependencyWaits(store, baseTime);
	expect(Object.values(readWatchdogAlerts(store))).toEqual([]);
	releaseTrackerDependencies(store);
	const status = (id: string) =>
		(store.database.prepare('SELECT status FROM items WHERE id = ?').get(id) as { status: string })
			.status;
	expect(status('downstrm1')).toBe('in_progress');
	expect(status('downstrm2')).toBe('blocked');
});
