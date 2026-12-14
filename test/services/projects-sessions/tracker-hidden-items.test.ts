import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

test('the local Tracker lists hidden items with their steps by id and title only', async () => {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(database, 'fixture-mac');
	const api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database));
	const add = (itemId: string, fields: object) =>
		store.appendLocal({ itemId, fields: { status: 'open', agent: 'harness', ...fields } });
	add('shown', { title: 'Invented work' });
	add('gone', { title: 'Invented old', deleted: 1 });
	add('same', { title: ' invented WORK', deleted: 1 });
	add('ignored', { title: 'Invented noise', status: 'ignored' });
	add('private', { title: 'Invented secret', sensitive: 1, notes: 'Invented note' });
	add('step', { title: 'Invented step', parent: 'private' });
	add('part', { title: 'Invented part', parent: 'step' });
	add('family', { title: 'Invented visit', agent: 'family' });
	const read = (path: string) => api.handle(new Request(`http://127.0.0.1:7700${path}`));
	const rows = (await (await read('/hidden-items')).json()) as { id: string }[];
	expect(rows.sort((a, b) => a.id.localeCompare(b.id))).toEqual([
		{ id: 'family', title: 'Invented visit', secret: true },
		{ id: 'gone', title: 'Invented old', secret: false },
		{ id: 'ignored', title: 'Invented noise', secret: false },
		{ id: 'part', title: 'Invented part', secret: true },
		{ id: 'private', title: 'Invented secret', secret: true },
		{ id: 'same', title: null, secret: false },
		{ id: 'step', title: 'Invented step', secret: true }
	]);
	expect((await read('/hidden-items/private')).status).toBe(404);
	for (const path of ['/home-items', '/reminder-items']) {
		const response = await read(path);
		expect(response.status).toBe(200);
		const list = await response.json();
		expect(list).toContainEqual(expect.objectContaining({ id: 'shown' }));
		expect(JSON.stringify(list)).not.toMatch(/notes|Invented note/);
	}
	expect((await read('/home-details?ids=shown')).status).toBe(200);
	expect((await read('/home-details?ids=sho')).ok).toBe(false);
	database.close();
});
