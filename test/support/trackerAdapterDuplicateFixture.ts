import { expect } from 'vitest';
import { adapterFixture, adapterIssue, adapterSourceId } from './trackerAdapterFixture';

export async function proveAdapterDuplicateIntake() {
	const { database, feed, service, store, items, markTracked } = adapterFixture();
	try {
		store.appendLocal({
			itemId: 'existing-ads',
			fields: { title: 'Marketing ads', status: 'blocked', agent: 'fixture' }
		});
		feed.issues = [adapterIssue({ title: 'Ad campaigns' })];
		await expect(service.poll(adapterSourceId)).resolves.toMatchObject({
			actions: [{ action: 'duplicate', matching_item_ids: ['existing-ads'], auto_launch: false }]
		});
		const overview = await items.handle(new Request('http://fixture.invalid/items?status=all'));
		expect(await overview.json()).toMatchObject([{ id: 'existing-ads', status: 'blocked' }]);
		const detail = await items.handle(new Request('http://fixture.invalid/items/existing-ads'));
		const { notes_log } = await detail.json();
		expect(notes_log).toContainEqual(
			expect.objectContaining({ text: expect.stringContaining('Tracker adapter skipped') })
		);
		expect(markTracked).not.toHaveBeenCalled();
	} finally {
		database.close();
	}
}
