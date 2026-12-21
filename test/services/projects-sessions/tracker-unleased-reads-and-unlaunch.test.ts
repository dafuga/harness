import { DatabaseSync } from 'node:sqlite';
import { afterEach, expect, test } from 'vitest';
import { trackerNodeApi } from '../../../src/services/projects-sessions/tracker-node-service/trackerNodeListeners';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSupervisorService } from '../../../src/services/projects-sessions/TrackerSupervisorService';

let db: DatabaseSync;
afterEach(() => db?.close());

test('reads and unlaunch stay available while jobs lease is held, fenced routes return 503', async () => {
	db = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'spoke',
		manualLaunch: true,
		now: () => 1_000_000
	});
	runtime.store.appendLocal({
		itemId: 'it0001',
		fields: { title: 'Queued item', status: 'open', auto: 'tok-1' }
	});
	const supervisor = new TrackerSupervisorService(runtime, {
		jobs: {
			current: () => undefined,
			run: async () => {}
		}
	});
	const call = (method: string, path: string, body?: object) =>
		trackerNodeApi(
			new Request('http://127.0.0.1:7701' + path, {
				method,
				...(body && {
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify(body)
				})
			}),
			runtime,
			supervisor,
			'fixture'
		);

	expect((await call('GET', '/items')).status).toBe(200);
	expect((await call('GET', '/items/it0001')).status).toBe(200);
	expect((await call('GET', '/digest')).status).toBe(200);
	const unlaunch = await call('POST', '/items/it0001/unlaunch', {});
	expect(unlaunch.status).toBe(200);
	const after = (await (await call('GET', '/items/it0001')).json()) as {
		schedule_off: boolean;
		auto: string | null;
	};
	expect(after).toMatchObject({ schedule_off: true, auto: null });
	expect((await call('POST', '/items/it0001/launch', {})).status).toBe(503);
	expect((await call('POST', '/coordination/claim', {})).status).toBe(503);
	expect((await call('POST', '/backup/now')).status).toBe(503);
});
