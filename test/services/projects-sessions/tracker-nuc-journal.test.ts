import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';

test('a scoped NUC replays only approved Harness history and advances through hidden pages', async () => {
	const node = 'dcnuc3';
	const secret = 'synthetic NUC journal key for regression';
	vi.stubEnv('TRACKER_NUC_EXCLUDED_TERMS', 'private-marker');
	const hubDb = new DatabaseSync(':memory:');
	const spokeDb = new DatabaseSync(':memory:');
	try {
		const { store, sync } = new TrackerNativeRuntimeService(hubDb, {
			node: 'hub',
			role: 'hub',
			syncResponder: {
				auth: new TrackerSyncAuthService(fixtureSecret),
				nodeAuth: new Map([[node, new TrackerSyncAuthService(secret)]])
			}
		});
		const local = new TrackerPersistenceService(spokeDb, node);
		const transport = wire(sync!);
		const client = (name: string, key: string) =>
			new TrackerSpokeSyncService({
				store: local,
				transport: (request) =>
					transport({ ...request, headers: { ...request.headers, 'x-tracker-node': name } }),
				secret: key,
				nodeScoped: name === node,
				pullWaitSeconds: 0
			});
		const add = (itemId: string, fields: Record<string, unknown>) =>
			store.appendLocal({ itemId, fields });
		const created_at = new Date().toISOString();
		add('foreign', { project: 'fixture-private', title: 'Private task', created_at });
		add('foreign', { project: 'harness', title: 'Renamed' });
		add('mentioned', { agent: 'harness', title: 'Clean title', created_at });
		add('mentioned', { 'note+': 'Historical PRIVATE-MARKER reference' });
		add('allowed', { agent: 'harness', title: 'Eligible task', created_at });
		add('allowed', { 'note+': 'Overflow proof' });
		add('hidden-tail', { title: 'Unclassified', created_at });
		const nuc = client(node, secret);
		expect(await nuc.pull()).toMatchObject({ status: 'applied', last: 7 });
		expect(local.opsSince(0, 100).map(({ item_id }) => item_id)).toEqual(['allowed', 'allowed']);
		add('hidden-tail', { title: 'Still unclassified' });
		expect(await nuc.pull()).toMatchObject({ status: 'applied', last: 8 });
		expect(local.maxSeq()).toBe(2);
		await expect(client('other', secret).pull()).rejects.toThrow();
		await expect(client(node, fixtureSecret).pull()).rejects.toThrow();
	} finally {
		vi.unstubAllEnvs();
		spokeDb.close();
		hubDb.close();
	}
});
