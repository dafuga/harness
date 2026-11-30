import { expect, test } from 'vitest';
import { TrackerAdapterRepository } from '../../../src/repositories/projects-sessions/TrackerAdapterRepository';
import { adapterFixture, adapterIssue, adapterSourceId } from '../../support/trackerAdapterFixture';

const longTitle =
	'Replace the leaking fixture valve (GH-17), then run the full overnight bench test';

test('intake stores a short issue title and keeps the full one in the journal', async () => {
	const { database, feed, service, store } = adapterFixture();
	try {
		feed.issues = [adapterIssue({ title: longTitle })];
		await service.poll(adapterSourceId);
		expect(store.opsSince(0, 1)).toMatchObject([
			{
				fields: {
					title: 'Replace the leaking fixture valve',
					notes: expect.stringContaining('https://github.com/example/widgets/issues/17'),
					'note+': `Original title: example/widgets #17: ${longTitle}`
				}
			}
		]);
	} finally {
		database.close();
	}
});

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
