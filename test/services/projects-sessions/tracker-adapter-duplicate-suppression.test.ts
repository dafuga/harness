import { expect, test } from 'vitest';
import { adapterFixture, adapterIssue, adapterSourceId } from '../../support/trackerAdapterFixture';

const sameIssueTitles = [
	'widgets#17: manual fix',
	'Widgets#17 manual fix',
	'example/widgets#17: manual fix',
	'example/widgets #17: manual fix',
	'Fix https://github.com/example/widgets/issues/17 today'
];

const otherWorkTitles = [
	'gadgets#17: another repository',
	'my-widgets#17: another repository',
	'other/widgets#17: another owner',
	'widgets#170: another issue',
	'Fix #17 with no repository named'
];

function manualItem(store: ReturnType<typeof adapterFixture>['store'], title: string) {
	store.appendLocal({
		itemId: 'manual-17',
		fields: { title, kind: 'task', agent: 'fixture', status: 'open' }
	});
}

test.each(sameIssueTitles)('intake links the existing item titled "%s"', async (title) => {
	const { database, service, store } = adapterFixture();
	try {
		manualItem(store, title);
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [{ action: 'link', item_id: 'manual-17', auto_launch: false }]
		});
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({ actions: [] });
		expect(database.prepare('SELECT id FROM items').all()).toEqual([{ id: 'manual-17' }]);
		expect(database.prepare('SELECT item_id FROM adapter_links').all()).toEqual([
			{ item_id: 'manual-17' }
		]);
	} finally {
		database.close();
	}
});

test.each(otherWorkTitles)('intake still creates an item beside "%s"', async (title) => {
	const { database, service, store } = adapterFixture();
	try {
		manualItem(store, title);
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [{ action: 'create' }]
		});
		expect(database.prepare('SELECT COUNT(*) AS items FROM items').get()).toEqual({ items: 2 });
	} finally {
		database.close();
	}
});

test('repeated polls and a repeated feed row never create a second item for one issue', async () => {
	const { database, feed, service, store } = adapterFixture();
	try {
		const issue = adapterIssue({ number: 2176 });
		feed.issues = [issue, issue];
		await service.poll(adapterSourceId);
		feed.now += 60_000;
		await service.poll(adapterSourceId);
		await service.poll(adapterSourceId, { backfill: true });
		expect(database.prepare('SELECT COUNT(*) AS items FROM items').get()).toEqual({ items: 1 });
		expect(store.opsSince(0, 10)).toHaveLength(1);
	} finally {
		database.close();
	}
});

test('issues already tracked as repo#number are linked, not duplicated (cgh902 and qwkrwm)', async () => {
	const { database, feed, service, store } = adapterFixture();
	try {
		for (const [itemId, title] of [
			['jzzygv', 'widgets#2176: offline download must auto-retry, never stall'],
			['yexegr', 'widgets#2177: faster offline downloads']
		]) {
			store.appendLocal({
				itemId,
				fields: { title, kind: 'task', agent: 'fixture', status: 'open' }
			});
		}
		feed.issues = [
			adapterIssue({ id: 2176, number: 2176, title: 'Offline download gives up' }),
			adapterIssue({ id: 2177, number: 2177, title: 'Make offline project downloads faster' }),
			adapterIssue({ id: 2178, number: 2178, title: 'Untracked report' })
		];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [
				{ action: 'link', item_id: 'jzzygv' },
				{ action: 'link', item_id: 'yexegr' },
				{ action: 'create' }
			]
		});
		expect(database.prepare('SELECT COUNT(*) AS items FROM items').get()).toEqual({ items: 3 });
	} finally {
		database.close();
	}
});
