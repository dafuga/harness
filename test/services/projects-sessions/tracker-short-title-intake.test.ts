import { expect, test } from 'vitest';
import { TrackerAdapterRepository } from '../../../src/repositories/projects-sessions/TrackerAdapterRepository';
import { reviewIncomingAdds } from '../../../src/services/projects-sessions/tracker-node-service/trackerDuplicateAdd';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { adapterFixture, adapterIssue, adapterSourceId } from '../../support/trackerAdapterFixture';

const longTitle =
	'Replace the leaking fixture valve (GH-17), then run the full overnight bench test';

test.each([
	[undefined, longTitle, 'Replace the leaking fixture valve'],
	[
		'GitHub',
		'_Staging - PDF drawing scale resets when switching pages and back_',
		'PDF drawing scale resets when switching pages and back'
	],
	[
		'Fixture Widgets',
		'Staging - External users disappear from the company invitation list',
		'External users disappear from the company invitation list'
	],
	[
		undefined,
		'_Staging - Takeoffs disappear after reopening the plan viewer_',
		'Takeoffs disappear after reopening the plan viewer'
	]
])(
	'intake stores a short issue title and keeps the full one in the journal (%s, %s)',
	async (titlePrefix, title, expected) => {
		const { database, feed, service, store } = adapterFixture({
			intakePolicy: () => ({ titlePrefix })
		});
		try {
			feed.issues = [adapterIssue({ title })];
			await service.poll(adapterSourceId);
			expect(store.opsSince(0, 1)).toMatchObject([
				{
					fields: {
						title: expected,
						notes: expect.stringContaining('https://github.com/example/widgets/issues/17'),
						'note+': `Original title: ${titlePrefix ?? 'example/widgets'} #17: ${title}`
					}
				}
			]);
		} finally {
			database.close();
		}
	}
);

test('intake still links an item whose issue reference was shortened away', async () => {
	const { database, feed, service, store } = adapterFixture();
	try {
		store.appendLocal({
			itemId: 'manual-17',
			fields: {
				title: `example/widgets #17: ${longTitle}`,
				kind: 'task',
				agent: 'fixture',
				status: 'open'
			}
		});
		feed.issues = [adapterIssue({ title: longTitle })];
		await service.poll(adapterSourceId);
		expect(database.prepare('SELECT item_id FROM adapter_links').all()).toEqual([
			{ item_id: 'manual-17' }
		]);
		expect(database.prepare('SELECT id FROM items').all()).toEqual([{ id: 'manual-17' }]);
		store.appendLocal({ itemId: 'manual-17', fields: { title: 'Bench the valve' } });
		expect(new TrackerAdapterRepository(database).candidates()).toMatchObject([
			{ id: 'manual-17', title: 'Bench the valve' }
		]);
	} finally {
		database.close();
	}
});

test('goals that only shorten to the same title are not reported as duplicates', () => {
	const { database, feed, store } = adapterFixture();
	try {
		const add = (itemId: string, title: string) =>
			store.appendLocal({
				itemId,
				fields: { title, project: 'fixture', status: 'open', created_at: itemId }
			});
		add('first', longTitle);
		add('other', 'Replace the leaking fixture valve, then repaint every pipe in the pump room');
		reviewIncomingAdds(store, ['other'], () => feed.now);
		expect(Object.keys(readWatchdogAlerts(store))).toEqual([]);
		add('repeat', longTitle);
		reviewIncomingAdds(store, ['repeat'], () => feed.now);
		expect(Object.keys(readWatchdogAlerts(store))).toEqual(['duplicate-fleet:repeat']);
	} finally {
		database.close();
	}
});
