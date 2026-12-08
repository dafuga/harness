import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHubChiefDelivery } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHubChiefMessages';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';

test('the hub periodically proposes semantic merges to CoS once per pair', async () => {
	const database = new DatabaseSync(':memory:');
	let at = Date.parse('2026-11-29T21:30:00Z');
	const now = () => at;
	const store = new TrackerPersistenceService(database, 'fixture-hub', { now });
	const tick = trackerHubChiefDelivery({ store, now, channel: () => undefined });
	const add = (id: string, title: string, notes?: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title,
				status: 'open',
				created_at: new Date(at).toISOString(),
				...(notes && { notes })
			}
		});
	try {
		add('yw4q4z', 'Tracker: hub stuck in open transaction; sessions vanish');
		await tick();
		at += 1_000;
		add('thxahb', 'Tracker: launch scheduler stalls on dispatch timeouts - fix for good');
		add('ggax0r', "Tracker: stale 'running' run blocks relaunch (tkbvwk #254)");
		add('6t6fda', 'Tracker: retry work blocked only on host or check capacity');
		add(
			'new-work',
			'Tracker: launch scheduler stalls on dispatch timeouts',
			'Tracker add override: Isolated repro'
		);
		await tick();
		expect(Object.values(readWatchdogAlerts(store))).toEqual([]);
		at += 60 * 60 * 1_000;
		await tick();
		expect(Object.values(readWatchdogAlerts(store))).toMatchObject([
			{
				item_id: 'thxahb',
				kind: 'cos-message',
				reason: expect.stringContaining('merge'),
				identity: 'yw4q4z'
			}
		]);
		expect(database.prepare('SELECT status FROM items WHERE id = ?').get('thxahb')).toMatchObject({
			status: 'open'
		});
		store.writeMeta({ watchdog_alerts: '{}' });
		at += 60 * 60 * 1_000;
		await tick();
		expect(Object.values(readWatchdogAlerts(store))).toEqual([]);
	} finally {
		database.close();
	}
});
