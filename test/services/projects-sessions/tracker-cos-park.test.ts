import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

let database: DatabaseSync;
let api: TrackerLocalApiService;
let now: number;

beforeEach(() => {
	now = Date.UTC(2026, 10, 30, 16, 0, 0);
	database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-mac', {
		now: () => now,
		chiefReview: 'local'
	});
	api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database, () => now), {
		now: () => now,
		planLaunch: (fields) => fields,
		runs: new TrackerRunReadRepository(database, store.node)
	});
});

afterEach(() => database.close());

function request(path: string, method = 'GET', payload?: object, actor = 'fixture-session') {
	return api.handle(
		new Request(`http://127.0.0.1:7700${path}`, {
			method,
			headers: { 'x-tracker-as': actor },
			body: payload ? JSON.stringify(payload) : undefined
		})
	);
}

test('Chief of Staff can park a blocked item without next_step and it leaves the list until then', async () => {
	const created = await (
		await request('/items', 'POST', { title: 'Box GPU host check', agent: 'harness' })
	).json();
	expect(
		(await request(`/items/${created.id}/block`, 'POST', { reason: 'Waiting on box' })).status
	).toBe(200);

	// Regular session still cannot park.
	expect(
		(
			await request(
				`/items/${created.id}/park`,
				'POST',
				{ until: '2026-12-05' },
				'tracker-run-9@mac'
			)
		).status
	).toBe(403);

	// Chief of Staff can park without next_step and without creating a Daniel question.
	const parked = await request(
		`/items/${created.id}/park`,
		'POST',
		{ until: '2026-12-05' },
		'Chief of Staff'
	);
	expect(parked.status).toBe(200);
	const parkedBody = await parked.json();
	expect(parkedBody.needs_daniel).toBe(false);
	expect(parkedBody.next_step).toBeUndefined();
	expect(parkedBody.parked_until).toBeTruthy();

	// Parked item leaves default and blocked lists until parked_until.
	expect(await (await request('/items')).json()).toEqual([]);
	expect(await (await request('/items?status=blocked')).json()).toEqual([]);

	// Once the park date passes, the item returns to the list.
	now = Date.parse(parkedBody.parked_until) + 60_000;
	expect(await (await request('/items?status=blocked')).json()).toMatchObject([{ id: created.id }]);
});

test('waiting-on-infra next_step does not set needs_daniel or create a Daniel question', async () => {
	const created = await (
		await request('/items', 'POST', { title: 'Resume box check', agent: 'harness' })
	).json();
	const updated = await request(
		`/items/${created.id}`,
		'PATCH',
		{ next_step: 'Resume once grok-box is reachable again (1mtpc4); recheck 15 Dec' },
		'Chief of Staff'
	);
	expect(updated.status).toBe(200);
	const body = await updated.json();
	expect(body.next_step).toBe('Resume once grok-box is reachable again (1mtpc4); recheck 15 Dec');
	expect(body.needs_daniel).toBe(false);
	expect(body.question).toBeNull();
	expect(await (await request('/items?flagged=1')).json()).toEqual([]);
});
