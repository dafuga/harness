import { expect, test, vi } from 'vitest';
import { trackerHostWatchdog } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { withTempDir } from '../../support/temporary';
import {
	alert,
	brokenDriver,
	cosDeliveryFixture,
	noon
} from '../../support/trackerCosDeliveryFixture';

/** A long-running hub keeps thousands of alerts (2,870 on 7 Dec 2026), most past the 7-day inbox window. */
const perItem = 100;

/** 7 Dec 2026: each alert pass loaded every alert's item with all its notes (about 1.4 s a pass). */
test('an alert pass checks each alert item without reading its notes, and keeps the same alerts', () =>
	cosDeliveryFixture(async ({ store }) => {
		const fields = {
			open0001: { title: 'Open item', status: 'in_progress' },
			done0001: { title: 'Finished item', status: 'done' },
			stuck0001: {
				title: 'Recovery item',
				status: 'blocked',
				blocked_reason: 'Tracker recovery: x'
			}
		};
		for (const [itemId, values] of Object.entries(fields)) {
			store.appendLocal({ itemId, fields: values });
			for (let note = 0; note < 5; note++) store.appendLocal({ itemId, fields: { 'note+': 'n' } });
		}
		const alerts: Record<string, ReturnType<typeof alert>> = {};
		for (const [itemId, kind, age] of [
			['open0001', 'alert', 8 * 24 * 3600_000],
			['done0001', 'alert', 8 * 24 * 3600_000],
			['stuck0001', 'recovery-failed', 0]
		] as const)
			for (let index = 0; index < perItem; index++) {
				const at = noon - age - index * 1000;
				alerts[`${itemId}:${index}`] = {
					...alert(kind, at),
					id: `${itemId}:${index}`,
					item_id: itemId
				};
			}
		store.writeMeta({ watchdog_alerts: JSON.stringify(alerts) });
		const prepare = vi.spyOn(store.database, 'prepare');
		await withTempDir('hnt-alert-items-', async (root) => {
			const watchdog = trackerHostWatchdog(
				store,
				{ chiefOfStaff: true, driver: brokenDriver(root) },
				{ now: () => noon, launch: undefined, slotCap: null }
			);
			const ids = watchdog.alerts().map(({ id }) => id);
			const fullNotesReads = prepare.mock.calls.filter(([sql]) => {
				const text = String(sql);
				return text.includes('item_notes') && !text.includes('hlc >= ?');
			});
			expect(fullNotesReads.length).toBe(0);
			expect(ids.filter((id) => id.startsWith('open0001:'))).toHaveLength(perItem);
			expect(ids.filter((id) => id.startsWith('stuck0001:'))).toHaveLength(perItem);
			expect(ids.filter((id) => id.startsWith('done0001:'))).toHaveLength(0);
		});
	}, 'daniel-primary-mbp'));
