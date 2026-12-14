import type { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { measureWorkload } from '../../../support/measureWorkload';
import { expect } from '../../../verificationExpect';
import { TrackerNotificationQueueRepository } from '../../../../src/repositories/projects-sessions/TrackerNotificationQueueRepository';
import { enqueueEvent } from '../../../../src/services/projects-sessions/tracker-notification-service/webhookEvents';
import type { WebhookPayload } from '../../../../src/services/projects-sessions/tracker-notification-service/notificationState.types';
import { chief, start } from '../../../services/projects-sessions/tracker-notification/fixture';
import { legacyTables, withFixtureFiles } from './legacyFixture';
import { fixtureRuntime } from './runtimeFixture';

const unit = 'repository.projects-sessions-tracker-notification-queue';
/** A long-running hub keeps every sent and dropped event; on 7 Dec 2026 it held 16,645. */
const history = 2000;
const openKey = 'changed|open-item|0001';

function putRow(db: DatabaseSync, key: string, status: string, at: number) {
	const payload = { event_id: key, event: 'changed', item_id: 'fixture-item', needs_daniel: false };
	db.prepare('INSERT INTO webhook_outbox VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
		key,
		'changed',
		'fixture-item',
		JSON.stringify(payload),
		status,
		1,
		at,
		status === 'dropped' ? 'no route' : null,
		at,
		status === 'sent' ? at + 5 : null
	);
}

function queueWithHistory(db: DatabaseSync) {
	db.exec(legacyTables);
	const queue = new TrackerNotificationQueueRepository(db, {
		resolveDestination: () => undefined,
		now: () => start
	});
	db.exec('BEGIN');
	for (let index = 0; index < history; index++)
		putRow(db, `changed|fixture-item|${index}`, index % 2 ? 'sent' : 'dropped', start + index);
	putRow(db, openKey, 'pending', start + history);
	db.exec('COMMIT');
	return queue;
}

test('a notification update loads only unsettled outbox rows, however much settled history it keeps', async () => {
	await measureWorkload(unit, 'settled-outbox-budget', () =>
		withFixtureFiles((files) => {
			const queue = queueWithHistory(files.open());
			expect(queue.update((state) => [...state.outbox.keys()])).toEqual([openKey]);
		})
	);
});

test('settled outbox rows still answer lookups, duplicate checks and status counts', async () => {
	await measureWorkload(unit, 'settled-outbox-history', () =>
		withFixtureFiles((files) => {
			const db = files.open();
			const queue = queueWithHistory(db);
			const sent = queue.update((state) => state.settledOutbox?.get('changed|fixture-item|1'));
			expect(sent).toMatchObject({ status: 'sent', sentAt: start + 6, itemId: 'fixture-item' });
			expect(queue.update((state) => state.settledOutbox?.get(openKey))).toBeUndefined();
			const since = queue.update((state) =>
				state.settledOutbox?.sentRows('fixture-item', ['changed'], start + history - 4)
			);
			expect(since?.map(({ key }) => key)).toEqual([
				'changed|fixture-item|1997',
				'changed|fixture-item|1999'
			]);
			queue.update((state) =>
				enqueueEvent(state, { event: 'changed' } as WebhookPayload, {
					key: 'changed|fixture-item|0',
					now: start
				})
			);
			const stored = db
				.prepare("SELECT status FROM webhook_outbox WHERE key = 'changed|fixture-item|0'")
				.get();
			expect(stored).toEqual({ status: 'dropped' });
			const status = fixtureRuntime(db).service.status();
			expect(status.webhook).toMatchObject({
				outbox: { dropped: history / 2, sent: history / 2, pending: 1 },
				last_sent_at: new Date(start + history - 1 + 5).toISOString()
			});
		})
	);
});

test('an in-flight attempt keeps its outbox rows loaded after they settle', async () => {
	await measureWorkload(unit, 'settled-outbox-in-flight', () =>
		withFixtureFiles((files) => {
			const db = files.open();
			const queue = queueWithHistory(db);
			const key = 'changed|fixture-item|4';
			queue.update((state) => {
				state.inFlight = {
					kind: 'outbox',
					keys: [key],
					startedAt: start,
					request: { id: 'fixture-request', destination: chief, body: '{}' }
				};
			});
			const loaded = queue.update((state) => state.outbox.get(key)?.status);
			expect(loaded).toBe('dropped');
		})
	);
});
