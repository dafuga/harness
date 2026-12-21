import { expect, test, vi } from 'vitest';
import {
	resolveUpstreamId,
	sweepDependencyWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { trackerHostWatchdog } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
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

test('dependency wait sweeps avoid LIKE table scans and repeated watchdog_alerts reads', () =>
	cosDeliveryFixture(async ({ store }) => {
		const past = new Date(noon - 60_000).toISOString();
		const count = 12;
		store.appendLocal({ itemId: 'upitem', fields: { title: 'Exact', status: 'open' } });
		store.appendLocal({ itemId: 'upitem01', fields: { title: 'Longer', status: 'open' } });
		store.appendLocal({ itemId: 'ambig01', fields: { title: 'Ambig 1', status: 'open' } });
		store.appendLocal({ itemId: 'ambig02', fields: { title: 'Ambig 2', status: 'open' } });
		for (let i = 0; i < count; i++) {
			const up = `depup${String(i).padStart(2, '0')}`;
			const down = `depdn${String(i).padStart(2, '0')}`;
			store.appendLocal({ itemId: up, fields: { title: `Up ${i}`, status: 'open' } });
			store.appendLocal({
				itemId: down,
				fields: {
					title: `Down ${i}`,
					status: 'blocked',
					blocked_on: up,
					blocked_recheck_at: past
				}
			});
		}
		expect(resolveUpstreamId(store.database, 'upitem')).toBe('upitem');
		expect(resolveUpstreamId(store.database, 'upitem0')).toBe('upitem01');
		expect(resolveUpstreamId(store.database, 'depup00')).toBe('depup00');
		expect(resolveUpstreamId(store.database, 'depup0')).toBeUndefined();
		expect(resolveUpstreamId(store.database, 'ambig')).toBeUndefined();
		expect(resolveUpstreamId(store.database, '')).toBeUndefined();

		sweepDependencyWaits(store, noon);
		const prepare = vi.spyOn(store.database, 'prepare');
		const getMeta = vi.spyOn(store, 'getMeta');
		sweepDependencyWaits(store, noon);

		const likeIdScans = prepare.mock.calls.filter(([sql]) =>
			String(sql).includes("id LIKE ? || '%'")
		);
		const alertBlobReads = getMeta.mock.calls.filter(([key]) => key === 'watchdog_alerts');
		expect(likeIdScans).toHaveLength(0);
		expect(alertBlobReads.length).toBeLessThanOrEqual(1);

		const parseSpy = vi.spyOn(JSON, 'parse');
		const first = readWatchdogAlerts(store);
		const second = readWatchdogAlerts(store);
		expect(parseSpy).not.toHaveBeenCalled();
		expect(Object.keys(first)).toHaveLength(count);
		delete first['depdn00:dependency-wait'];
		expect(Object.keys(second)).toHaveLength(count);
		expect(Object.keys(readWatchdogAlerts(store))).toHaveLength(count);
	}, 'daniel-primary-mbp'));
