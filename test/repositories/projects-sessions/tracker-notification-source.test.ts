import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNotificationSourceRepository } from '../../../src/repositories/projects-sessions/TrackerNotificationSourceRepository';
import type { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import {
	notificationFixture,
	start,
	wire,
	worker
} from '../../services/projects-sessions/tracker-notification/fixture';

test('delivers a committed item completion once through the shared Tracker journal source', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const reference = 'https://fixture.invalid/complete';
		const fixture = notificationFixture();
		const {
			items: api,
			notifications,
			store
		} = new TrackerNativeRuntimeService(database, {
			node: 'fixture-owner',
			role: 'spoke',
			now: () => start,
			timeZone: 'Europe/Lisbon',
			notification: {
				queue: fixture.queue,
				destinations: fixture.options.destinations,
				resolveDestination: (target) =>
					target && typeof target === 'object' && 'url' in target && target.url === reference
						? worker
						: undefined
			}
		});
		if (!notifications) throw new Error('Fixture notification service is required');
		const create = await post(api, '/items', { title: 'Fixture task', callback_url: reference });
		expect(create.status).toBe(201);
		const { id } = await create.json();
		await notifications.tick();
		expect(fixture.calls).toHaveLength(0);
		const complete = await post(api, `/items/${id}/done`, { note: 'Fixture completion note' });
		expect(complete.status).toBe(200);
		await Promise.all([notifications.tick(), notifications.tick()]);
		expect(fixture.calls).toHaveLength(1);
		expect(fixture.calls[0].destination).toEqual(worker);
		expect(wire(fixture.calls[0])).toMatchObject({
			events: ['done'],
			node: 'fixture-owner',
			item: { id, status: 'done', notes_log: [{ text: 'Fixture completion note' }] }
		});
		expect(JSON.stringify(fixture.calls[0])).not.toContain(reference);
		expect(store.maxSeq()).toBe(2);
	} finally {
		database.close();
	}
});

function post(api: TrackerLocalApiService, path: string, payload: object) {
	return api.handle(
		new Request(`http://fixture.invalid${path}`, { method: 'POST', body: JSON.stringify(payload) })
	);
}

test('notification item scans use partial indexes instead of full-table items scans', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const { items: api, store } = new TrackerNativeRuntimeService(database, {
			node: 'fixture-owner',
			role: 'spoke',
			now: () => start,
			timeZone: 'Europe/Lisbon'
		});
		const remind = await post(api, '/items', {
			title: 'Scheduled reminder',
			remind_at: new Date(start - 1000).toISOString()
		});
		expect(remind.status).toBe(201);
		const flagged = await post(api, '/items', { title: 'Flagged task', due: '2026-06-01' });
		expect(flagged.status).toBe(201);
		const callback = await post(api, '/items', {
			title: 'Callback task',
			callback_url: 'https://fixture.invalid/cb'
		});
		expect(callback.status).toBe(201);
		const done = await post(api, '/items', { title: 'Done task' });
		const { id: doneId } = await done.json();
		await post(api, `/items/${doneId}/done`, {});

		const plan = (sql: string) =>
			(database.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
				.map((row) => row.detail)
				.join(' | ');

		expect(
			plan(
				"SELECT id FROM items WHERE remind_at <= '2026-12-31T00:00:00.000Z' AND title IS NOT NULL AND deleted = 0 AND status NOT IN ('done', 'ignored')"
			)
		).toMatch(/USING.*INDEX items_remind_at/);
		expect(
			plan(
				"SELECT id FROM items WHERE deleted = 0 AND title IS NOT NULL AND status = 'ignored' AND ignored_until IS NOT NULL"
			)
		).toMatch(/USING.*INDEX items_ignored_until/);
		expect(
			plan(
				"SELECT id FROM items WHERE title IS NOT NULL AND deleted = 0 AND status NOT IN ('done', 'ignored') AND (needs_daniel = 1 OR due IS NOT NULL)"
			)
		).toMatch(/USING.*INDEX items_direct_reminder/);
		expect(plan('SELECT id FROM items WHERE title IS NOT NULL AND callback IS NOT NULL')).toMatch(
			/USING.*INDEX items_callback/
		);

		const source = new TrackerNotificationSourceRepository(store, {
			timeZone: 'Europe/Lisbon',
			resolveDestination: () => worker
		});
		expect(source.scheduledItems(start).map((item) => item.title)).toEqual(['Scheduled reminder']);
		expect(source.directReminderItems().map((item) => item.title)).toEqual(['Flagged task']);
		expect(source.callbackItems().map((item) => item.title)).toEqual(['Callback task']);
	} finally {
		database.close();
	}
});
