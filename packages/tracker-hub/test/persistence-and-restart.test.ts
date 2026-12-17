import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import { trackerUpstreamLink } from '../../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

function createRuntime(node: string, startMs: number) {
	const db = new DatabaseSync(':memory:');
	let tick = startMs;
	const runtime = new TrackerNativeRuntimeService(db, {
		node,
		role: 'spoke',
		now: () => (tick += 10),
		storage: { databaseId: () => `spoke-${node}-db` }
	});
	return { db, runtime };
}

function connectSpoke(secret: string, origin: string, runtime: TrackerNativeRuntimeService) {
	const link = trackerUpstreamLink({ url: origin, nodeScoped: true }, secret, 'hub', false);
	return new TrackerSpokeSyncService({
		store: runtime.store,
		secret: link.secret,
		nodeScoped: link.nodeScoped,
		relayOps: link.relayOps,
		pullWaitSeconds: 0,
		transport: (request) => link.transport(request, new AbortController().signal)
	});
}

async function seedInitialItem(
	hub: HubWorkerFixture,
	dcnuc: TrackerNativeRuntimeService,
	harbor: TrackerNativeRuntimeService,
	secrets: { dcnuc: string; harbor: string }
): Promise<string> {
	const dcnucSync = connectSpoke(secrets.dcnuc, hub.origin, dcnuc);
	const harborSync = connectSpoke(secrets.harbor, hub.origin, harbor);
	const created = await dcnuc.items.handle(
		new Request('http://fixture.invalid/items', {
			method: 'POST',
			body: JSON.stringify({ title: 'Survives hub restart' })
		})
	);
	const { id } = (await created.json()) as { id: string };
	expect(await dcnucSync.push()).toBe(1);
	expect(await harborSync.pull()).toMatchObject({ status: 'applied', last: 1 });
	expect(await dcnucSync.pull()).toMatchObject({ status: 'applied', last: 1 });
	return id;
}

async function verifyPostRestartSync(
	hub: HubWorkerFixture,
	dcnuc: TrackerNativeRuntimeService,
	harbor: TrackerNativeRuntimeService,
	options: { id: string; dcnucSecret: string; harborSecret: string }
): Promise<void> {
	expect((await hub.fetch('/admin/import/status')).status).toBe(404);
	const healthRes = await hub.send({
		method: 'GET',
		path: '/sync/health',
		node: 'dcnuc3',
		secret: options.dcnucSecret
	});
	expect(await healthRes.json()).toEqual({
		ok: true,
		hub: 'cloudflare-hub',
		db_id: 'persisted-hub-db-1',
		max: 1
	});
	const dcnucSync = connectSpoke(options.dcnucSecret, hub.origin, dcnuc);
	const harborSync = connectSpoke(options.harborSecret, hub.origin, harbor);
	await harbor.items.handle(
		new Request(`http://fixture.invalid/items/${options.id}/note`, {
			method: 'POST',
			body: JSON.stringify({ text: 'Post-restart note from harbor' })
		})
	);
	expect(await harborSync.push()).toBe(1);
	expect(await dcnucSync.pull()).toMatchObject({ status: 'applied', last: 2 });
	const item = (await (
		await dcnuc.items.handle(new Request(`http://fixture.invalid/items/${options.id}`))
	).json()) as { notes_log: Array<{ text: string }> };
	expect(item.notes_log).toMatchObject([{ text: 'Post-restart note from harbor' }]);
}

test('persists DO SQLite state across hub restart and spokes reconnect cleanly', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'tracker-hub-do-persist-'));
	const dcnucSecret = 'synthetic-secret-dcnuc3-restart-32b';
	const harborSecret = 'synthetic-secret-harbor-restart-32b';
	const nodeSecrets = {
		[nodeSecretEnvKey('dcnuc3')]: dcnucSecret,
		[nodeSecretEnvKey('harbor-mbp-2')]: harborSecret
	};
	const dcnuc = createRuntime('dcnuc3', 1_765_950_000_000);
	const harbor = createRuntime('harbor-mbp-2', 1_765_950_010_000);
	let hub: HubWorkerFixture | undefined;
	try {
		hub = await startHubWorker({
			node: 'cloudflare-hub',
			dbId: 'persisted-hub-db-1',
			syncSecret: '',
			nodeSecrets,
			persistPath
		});
		const id = await seedInitialItem(hub, dcnuc.runtime, harbor.runtime, {
			dcnuc: dcnucSecret,
			harbor: harborSecret
		});
		await hub.stop();
		hub = await startHubWorker({
			node: 'cloudflare-hub',
			syncSecret: '',
			nodeSecrets,
			persistPath
		});
		await verifyPostRestartSync(hub, dcnuc.runtime, harbor.runtime, {
			id,
			dcnucSecret,
			harborSecret
		});
	} finally {
		await hub?.stop();
		dcnuc.db.close();
		harbor.db.close();
		rmSync(persistPath, { recursive: true, force: true });
	}
}, 20_000);
