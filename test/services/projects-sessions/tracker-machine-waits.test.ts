import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

const hub = 'daniel-primary-mbp';
const mb2 = 'harbor-mbp-2';
const owner = 'Harness Coder';
const now = () => Date.UTC(2026, 10, 27, 20, 1);
const nextCheck = new Date(now() + 60_000).toISOString();
const wait = {
	owner,
	launchHost: hub,
	nextCheck,
	scope: 'focused',
	prerequisites: [{ kind: 'host-reachable', host: mb2 }]
};

test('a block can explicitly opt into a focused capacity retry', async () => {
	const db = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(db, hub, { now });
		const items = new TrackerItemReadRepository(db, now);
		const api = new TrackerLocalApiService(store, items, { now });
		const id = 'hbmb8gtest';
		store.appendLocal({
			itemId: id,
			fields: { title: 'Verify PR 442', owner, status: 'in_progress' }
		});
		const block = (body: object) =>
			api.handle(
				new Request(`http://fixture.local/items/${id}/block`, {
					method: 'POST',
					body: JSON.stringify(body)
				})
			);
		expect((await block({ machine_wait: wait })).status).toBe(200);
		expect(items.getStored(id)).toMatchObject({
			status: 'blocked',
			blocked_reason: expect.stringContaining(mb2)
		});
		expect((await block({ reason: 'Waiting for the active viewer to be released' })).status).toBe(
			200
		);
		expect((await block({ machine_wait: wait })).status).toBe(409);
		expect(items.getStored(id)).toMatchObject({
			status: 'blocked',
			blocked_reason: 'Waiting for the active viewer to be released'
		});
	} finally {
		db.close();
	}
});
