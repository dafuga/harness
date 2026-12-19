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

const writer = { node: 'dcnuc3', secret: 'synthetic-secret-dcnuc3-restart-32b' };
const reader = { node: 'harbor-mbp-2', secret: 'synthetic-secret-harbor-restart-32b' };
const nodeSecrets = {
	[nodeSecretEnvKey(writer.node)]: writer.secret,
	[nodeSecretEnvKey(reader.node)]: reader.secret
};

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
	harbor: TrackerNativeRuntimeService
): Promise<string> {
	const dcnucSync = connectSpoke(writer.secret, hub.origin, dcnuc);
	const harborSync = connectSpoke(reader.secret, hub.origin, harbor);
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
		const id = await seedInitialItem(hub, dcnuc.runtime, harbor.runtime);
		await hub.stop();
		hub = await startHubWorker({
			node: 'cloudflare-hub',
			syncSecret: '',
			nodeSecrets,
			persistPath
		});
		await verifyPostRestartSync(hub, dcnuc.runtime, harbor.runtime, {
			id,
			dcnucSecret: writer.secret,
			harborSecret: reader.secret
		});
	} finally {
		await hub?.stop();
		dcnuc.db.close();
		harbor.db.close();
		rmSync(persistPath, { recursive: true, force: true });
	}
}, 20_000);

const reminderTime = '2027-01-02T10:00:00Z';
const run = { id: 17, item_id: 'task', status: 'running' };

function operation(node: string, tick: number, item_id: string, fields: Record<string, unknown>) {
	const hlc = `001765950000000-00000${tick}-${node}`;
	return { node, hlc, op_id: hlc, item_id, fields };
}

const task = operation(writer.node, 1, 'task', { title: 'Review schedule', status: 'open' });
const reminder = operation(writer.node, 3, 'alarm', { kind: 'reminder', remind_at: reminderTime });

function post(hub: HubWorkerFixture, peer: typeof writer, path: string, body: object) {
	return hub.send({ ...peer, method: 'POST', path, text: JSON.stringify(body) });
}

async function checkJournal(hub: HubWorkerFixture) {
	const duplicate = { ...task, fields: { title: 'Must not overwrite' } };
	const retry = { node: writer.node, ops: [duplicate, reminder] };
	expect(await (await post(hub, writer, '/sync/push', retry)).json()).toMatchObject({
		applied: 0,
		last: 2
	});
	const stale = operation(reader.node, 2, 'alarm', {
		title: 'Call',
		remind_at: '2027-01-01T10:00:00Z'
	});
	const mixed = { node: reader.node, ops: [stale, task] };
	expect((await post(hub, reader, '/sync/push', mixed)).status).toBe(403);
	const accepted = await post(hub, reader, '/sync/push', { node: reader.node, ops: [stale] });
	expect(await accepted.json()).toMatchObject({ applied: 1, last: 3 });
	const pull = await hub.send({ ...reader, method: 'GET', path: '/sync/pull?since=1' });
	expect(await pull.json()).toMatchObject({ last: 3, ops: [reminder, stale] });
	const rows = await hub.query<{ state: string; clocks: string }>(
		'SELECT state, clocks FROM items ORDER BY id'
	);
	expect(rows.map((row) => JSON.parse(row.state))).toEqual([
		{ ...reminder.fields, title: 'Call' },
		task.fields
	]);
	expect(JSON.parse(rows[0].clocks)).toMatchObject({ remind_at: reminder.hlc, title: stale.hlc });
}

async function checkHistory(hub: HubWorkerFixture) {
	const machine = '/sync/machine';
	const original = { ...run, node: writer.node };
	const first = await post(hub, reader, machine, { runs: [run] });
	expect(await first.json()).toMatchObject({ run_history: [original] });
	const finished = { ...run, status: 'finished' };
	const invalid = await post(hub, writer, machine, { sample: [], runs: [finished] });
	expect(invalid.status).toBe(400);
	expect(await (await post(hub, reader, machine, {})).json()).toMatchObject({
		run_history: [original]
	});
	const report = { runs: [finished, { id: null }] };
	const response = await post(hub, writer, machine, report);
	expect(await response.json()).toMatchObject({ run_history: [{ ...run, node: reader.node }] });
	const feed = 'SELECT rowid, id, updated_at FROM run_feed ORDER BY id';
	const before = await hub.query(feed);
	expect((await post(hub, writer, machine, report)).status).toBe(200);
	expect(await hub.query(feed)).toEqual(before);
	const history = await post(hub, reader, machine, {});
	expect(await history.json()).toMatchObject({ run_history: [{ ...finished, node: writer.node }] });
	expect(await hub.query('SELECT id FROM runs ORDER BY id')).toEqual(
		[writer, reader].map((peer) => ({ id: JSON.stringify([peer.node, run.id]) }))
	);
}

test('reopens task, reminder and run storage before replay and conflicting updates', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'tracker-hub-replay-'));
	const options = { syncSecret: '', nodeSecrets, persistPath };
	let hub: HubWorkerFixture | undefined;
	try {
		hub = await startHubWorker(options);
		const batch = { node: writer.node, ops: [task, reminder] };
		const push = await post(hub, writer, '/sync/push', batch);
		expect(await push.json()).toMatchObject({ applied: 2, last: 2 });
		expect((await post(hub, writer, '/sync/machine', { runs: [run] })).status).toBe(200);
		await hub.stop();
		hub = await startHubWorker(options);
		await checkJournal(hub);
		await checkHistory(hub);
	} finally {
		await hub?.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
}, 20_000);
