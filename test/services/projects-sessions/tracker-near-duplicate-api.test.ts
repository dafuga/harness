import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

test('item adds refuse recent completions and allow a reasoned override or a linked subtask', async () => {
	const database = new DatabaseSync(':memory:');
	let at = Date.parse('2026-11-29T21:30:00Z');
	const now = () => at;
	const store = new TrackerPersistenceService(database, 'fixture-mac', { now });
	const items = new TrackerItemReadRepository(database, now);
	const api = new TrackerLocalApiService(store, items, { now });
	const post = (path: string, body?: object) =>
		api.handle(
			new Request(`http://localhost${path}`, { method: 'POST', body: JSON.stringify(body) })
		);
	try {
		const { id } = await (await post('/items', { title: 'Marketing ads' })).json();
		await post(`/items/${id}/done`);
		const before = store.maxSeq();
		const refused = await post('/items', {
			title: 'Ad campaigns',
			question: 'What is the budget?'
		});
		expect(refused.status).toBe(409);
		expect(await refused.json()).toMatchObject({
			code: 'open_duplicate',
			error: expect.stringContaining(`tracker reopen ${id}`),
			matches: [{ id, status: 'done' }]
		});
		expect((await post('/items', { title: 'Ad campaigns', new: ' ' })).status).toBe(400);
		expect(store.maxSeq()).toBe(before);
		at += 15 * 86_400_000;
		const { id: current } = await (await post('/items', { title: 'Ad campaigns' })).json();
		const subtask = await post('/items', { title: 'Marketing ads', parent: current.slice(0, 6) });
		expect(subtask.status).toBe(201);
		expect(await subtask.json()).toMatchObject({ parent: current });
		const override = await post('/items', {
			title: 'Marketing ads',
			new: 'Independent client budget',
			notes: 'Brief'
		});
		expect(override.status).toBe(201);
		expect(await override.json()).toMatchObject({
			notes: 'Brief\n\nTracker add override: Independent client budget'
		});
		const concurrent = await Promise.all([
			post('/items', { title: 'Fix checkout login' }),
			post('/items', { title: 'Fix checkout sign-in' })
		]);
		expect(concurrent.map(({ status }) => status).sort()).toEqual([201, 409]);
	} finally {
		database.close();
	}
});
