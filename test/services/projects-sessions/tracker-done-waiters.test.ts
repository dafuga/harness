import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRecurringRepository } from '../../../src/repositories/projects-sessions/TrackerRecurringRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';

let database: DatabaseSync;
let store: TrackerPersistenceService;
let api: TrackerLocalApiService;
let now: number;

beforeEach(() => {
	now = Date.UTC(2026, 11, 2, 12, 0);
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, 'fixture-mac', {
		now: () => now,
		chiefReview: 'local'
	});
	const recurring = new TrackerRecurringRepository(store);
	api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database), {
		now: () => now,
		planLaunch: (fields) => fields,
		runs: new TrackerRunReadRepository(database, store.node),
		recurring: { role: 'hub', history: (id, limit) => recurring.history(id, limit) }
	});
});

afterEach(() => database.close());

function request(path: string, method = 'GET', payload?: object, actor = 'fixture-actor') {
	return api.handle(
		new Request(`http://127.0.0.1:7700${path}`, {
			method,
			headers: { 'x-tracker-as': actor },
			body: payload ? JSON.stringify(payload) : undefined
		})
	);
}

test('marking an item done records a CoS alert for blocked items naming its ID', async () => {
	const blocker = await (await request('/items', 'POST', { title: 'Vault runner setup' })).json();
	const shortId = blocker.id.slice(0, 6);
	const waiter = await (await request('/items', 'POST', { title: 'R2 token setup' })).json();
	const unrelated = await (await request('/items', 'POST', { title: 'Unrelated task' })).json();

	await request(`/items/${waiter.id}/block`, 'POST', { reason: `waiting on ${shortId}` });
	await request(`/items/${unrelated.id}/block`, 'POST', { reason: 'waiting on zzzzzz' });

	const doneRes = await request(`/items/${blocker.id}/done`, 'POST', { note: 'finished' });
	expect(doneRes.status).toBe(200);

	const alerts = Object.values(readWatchdogAlerts(store)).filter(
		(alert) => alert.kind === 'blocker-done'
	);
	expect(alerts).toHaveLength(1);
	expect(alerts[0]).toMatchObject({
		item_id: waiter.id,
		kind: 'blocker-done',
		identity: `${blocker.id}:${waiter.id}`
	});
	expect(alerts[0].reason).toContain(shortId);
	expect(alerts[0].reason).toContain(`waiting on ${shortId}`);
});
