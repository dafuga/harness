import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

test('acknowledges only the displayed messages and keeps history on a finished item', async () => {
	const { request, store } = fixture();
	expect(
		await request('/items/finished01/inform', { text: 'The review is underway.' })
	).toMatchObject({
		status: 200
	});
	const viewed = await (await request('/items/finished01')).json();
	expect(viewed).toMatchObject({
		status: 'done',
		unread_info: [
			{ text: 'The review is underway.', by: 'fixture-actor', at: '2026-11-29T12:00:00.000Z' }
		]
	});
	const { id } = viewed.unread_info[0];
	expect(await request('/items/finished01/inform', { text: 'The review passed.' })).toMatchObject({
		status: 200
	});
	expect(await request('/items/finished01/read', { through: id })).toMatchObject({ status: 200 });
	const acknowledged = await (await request('/items/finished01')).json();
	expect(acknowledged.unread_info).toHaveLength(1);
	expect(acknowledged.unread_info[0].text).toBe('The review passed.');
	expect((await (await request('/digest')).json()).for_you).toMatchObject([
		{ id: 'finished01', unread_info: acknowledged.unread_info }
	]);

	const seq = store.maxSeq();
	await request('/items/finished01/read', { through: id });
	expect(store.maxSeq()).toBe(seq);
	await request('/items/finished01/read', {});
	expect((await (await request('/digest')).json()).for_you).toEqual([]);
	expect(JSON.stringify(await (await request('/items/finished01')).json())).toContain(
		'The review is underway.'
	);
});

function fixture() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const now = () => Date.UTC(2026, 10, 29, 12);
	const store = new TrackerPersistenceService(database, 'fixture-mac', { now });
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database), { now });
	store.appendLocal({
		itemId: 'finished01',
		fields: { title: 'Review proposal', status: 'done', kind: 'task' }
	});
	const request = (path: string, body?: object) =>
		api.handle(
			new Request('http://127.0.0.1' + path, {
				method: body ? 'POST' : 'GET',
				headers: { 'x-tracker-as': 'fixture-actor' },
				body: JSON.stringify(body)
			})
		);
	return { request, store };
}
