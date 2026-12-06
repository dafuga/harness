import { expect, test } from 'vitest';
import { trackerHostWatchdog } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { withTempDir } from '../../support/temporary';
import {
	alert,
	brokenDriver,
	cosDeliveryFixture,
	noon
} from '../../support/trackerCosDeliveryFixture';

/** Nov 27: check-in alerts for sessions that had ended were replayed to Chief of Staff. */
test('a failed check-in for a session that is gone is not offered to Chief of Staff', () =>
	cosDeliveryFixture(async ({ store, items }) => {
		store.appendLocal({
			itemId: 'worker0001',
			fields: { title: 'Ended session', status: 'in_progress' }
		});
		const checkIn = {
			...alert('idle', noon),
			session: 'auto-worker-r1',
			reason: 'Could not verify submission of the watchdog check-in in auto-worker-r1.'
		};
		store.writeMeta({ watchdog_alerts: JSON.stringify({ 'worker0001:idle': checkIn }) });
		expect(items.getStored('worker0001').status).toBe('in_progress');
		await withTempDir('hnt-cos-gone-', async (root) => {
			const watchdog = trackerHostWatchdog(
				store,
				{ chiefOfStaff: true, driver: brokenDriver(root) },
				{ now: () => noon, launch: undefined, slotCap: null }
			);
			expect(watchdog.alerts()).not.toContainEqual(expect.objectContaining({ id: checkIn.id }));
		});
	}, 'daniel-primary-mbp'));
