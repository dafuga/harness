import { DatabaseSync } from 'node:sqlite';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

test('only a start from outside a managed run records a hand session signal', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const store = new TrackerPersistenceService(database, 'harbor-mbp-2');
		new TrackerDispatchRepository(store);
		const items = new TrackerItemReadRepository(database);
		const api = new TrackerLocalApiService(store, items, {
			runs: new TrackerRunReadRepository(database, 'harbor-mbp-2')
		});
		const start = async (itemId: string, payload: object) => {
			store.appendLocal({ itemId, fields: { title: 'Work', kind: 'task', notes: 'A brief' } });
			const request = new Request(`http://127.0.0.1:7700/items/${itemId}/start`, {
				method: 'POST',
				body: JSON.stringify(payload)
			});
			expect((await api.handle(request)).status).toBe(200);
			return items.getStored(itemId).notes_log.map(({ text }) => text);
		};
		expect(await start('abc123def4', { session_run: '7' })).toEqual([]);
		expect(await start('byhand1234', {})).toEqual(['Session started by hand on harbor-mbp-2.']);
	} finally {
		database.close();
	}
});
