import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { ensureTrackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import {
	launchWithoutRunKind,
	watchLaunchRequests
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { seedEndedReceipt } from '../../support/trackerSessionRecoveryFixture';

const host = 'daniel-primary-mbp';
const baseNow = 1_800_000_000_000;

test('launch waits under 5 minutes raise nothing and alert once 5 minutes pass', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, host, { now: () => baseNow });
	ensureTrackerRunSchema(db);
	store.appendLocal({
		itemId: 'waitlaunch1',
		fields: {
			title: 'Manual wait',
			kind: 'task',
			status: 'open',
			auto: 'tok-1',
			launch_source: 'manual',
			launch_target: host,
			'note+': `auto-launch requested on ${host}`
		}
	});
	expect(watchLaunchRequests(store, baseNow + 4 * 60_000 + 59_000)).toBe(false);
	expect(readWatchdogAlerts(store)).toEqual({});
	expect(watchLaunchRequests(store, baseNow + 5 * 60_000)).toBe(true);
	expect(Object.values(readWatchdogAlerts(store))).toMatchObject([
		{ item_id: 'waitlaunch1', kind: launchWithoutRunKind }
	]);
});

test('dependency waits under 5 minutes raise nothing and alert after 5 minutes', () => {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const store = new TrackerPersistenceService(db, host, { now: () => baseNow });
	ensureTrackerRunSchema(db);
	store.appendLocal({
		itemId: 'upstrm0001',
		fields: { title: 'Upstream', kind: 'task', status: 'in_progress', computer: host }
	});
	store.appendLocal({
		itemId: 'downst0001',
		fields: {
			title: 'Downstream',
			kind: 'task',
			status: 'blocked',
			blocked_on: 'upstrm0001',
			blocked_reason: 'waiting on upstrm0001',
			owner: 'Chief of Staff',
			computer: host
		}
	});
	seedEndedReceipt(db, {
		itemId: 'upstrm0001',
		now: baseNow,
		outcome: 'abandoned',
		reason: 'session exited'
	});
	sweepDependencyWaits(store, baseNow + 4 * 60_000 + 59_000);
	expect(Object.values(readWatchdogAlerts(store))).toEqual([]);
	sweepDependencyWaits(store, baseNow + 5 * 60_000);
	expect(Object.values(readWatchdogAlerts(store))).toMatchObject([
		{ item_id: 'downst0001', kind: dependencyWaitAlertKind }
	]);
});
