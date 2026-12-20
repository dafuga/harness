import {
	chiefHubOptions,
	chiefTestClient,
	chiefTestTokens,
	fakeHttpsSink
} from './support/fakeHttpsSink';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import { trackerUpstreamLink } from '../../../src/services/projects-sessions/tracker-node-service/trackerUpstreamLink';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import type { SpokeHarness } from './multi-spoke-sync.types';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const fleetNodes = ['daniel-primary-mbp', 'harbor-mbp-2', 'dcnuc3', 'claude-cloud'] as const;

function createSpoke(node: string, secret: string, origin: string, clockMs: number): SpokeHarness {
	const database = new DatabaseSync(':memory:');
	let tick = clockMs;
	const runtime = new TrackerNativeRuntimeService(database, {
		node,
		role: 'spoke',
		now: () => (tick += 10),
		storage: { databaseId: () => `spoke-db-${node}` }
	});
	const link = trackerUpstreamLink({ url: origin, nodeScoped: true }, secret, 'hub', false);
	const sync = new TrackerSpokeSyncService({
		store: runtime.store,
		secret: link.secret,
		nodeScoped: link.nodeScoped,
		relayOps: link.relayOps,
		pullWaitSeconds: 0,
		transport: (request) => link.transport(request, new AbortController().signal)
	});
	return {
		node,
		database,
		runtime,
		sync,
		local: (path, method = 'GET', body) =>
			runtime.items.handle(
				new Request('http://tracker-fixture.invalid' + path, {
					method,
					body: body ? JSON.stringify(body) : undefined
				})
			)
	};
}

async function assertConverged(spokes: readonly SpokeHarness[], hub: HubWorkerFixture, id: string) {
	for (const spoke of spokes) {
		expect(spoke.runtime.store.maxSeq()).toBe(5);
		const item = (await (await spoke.local(`/items/${id}`)).json()) as Record<string, unknown>;
		expect(item).toMatchObject({
			title: 'Cloudflare hub rollout',
			owner: 'dcnuc3',
			status: 'done',
			notes_log: [
				{ node: 'harbor-mbp-2', text: 'Harbor note' },
				{ node: 'claude-cloud', text: 'Cloud finished' }
			]
		});
	}
	const [stored] = await hub.query<{ state: string }>('SELECT state FROM items WHERE id = ?', id);
	expect(JSON.parse(stored.state)).toMatchObject({
		title: 'Cloudflare hub rollout',
		owner: 'dcnuc3',
		status: 'done'
	});
	const notes = await hub.query<{ node: string; text: string }>(
		'SELECT node, text FROM item_notes WHERE item_id = ? ORDER BY hlc',
		id
	);
	expect(notes).toEqual([
		{ node: 'harbor-mbp-2', text: 'Harbor note' },
		{ node: 'claude-cloud', text: 'Cloud finished' }
	]);
}

test('four spokes converge on pushes, pulls, concurrent conflicts, and reject bad HMAC', async () => {
	const secrets = Object.fromEntries(
		fleetNodes.map((node, index) => [node, `synthetic-secret-${node}-${index}-32bytes-ok`])
	);
	const envSecrets = Object.fromEntries(
		fleetNodes.map((node) => [nodeSecretEnvKey(node), secrets[node]])
	);
	const hub = await startHubWorker({
		node: 'cloudflare-hub',
		dbId: 'cf-hub-db-1',
		syncSecret: '',
		nodeSecrets: envSecrets
	});
	const spokes = fleetNodes.map((node, index) =>
		createSpoke(node, secrets[node], hub.origin, 1_765_900_000_000 + index * 1000)
	);
	try {
		const [primary, harbor, nuc, cloud] = spokes;
		const created = await primary.local('/items', 'POST', { title: 'Cloudflare hub rollout' });
		expect(created.status).toBe(201);
		const { id } = (await created.json()) as { id: string };
		const path = `/items/${id}`;
		expect(await primary.sync.push()).toBe(1);
		for (const spoke of spokes) {
			expect(await spoke.sync.pull()).toMatchObject({ status: 'applied', hub: 'cloudflare-hub' });
		}
		expect((await primary.local(path, 'PATCH', { status: 'in_progress' })).status).toBe(200);
		expect((await harbor.local(path + '/note', 'POST', { text: 'Harbor note' })).status).toBe(200);
		expect((await nuc.local(path, 'PATCH', { owner: 'dcnuc3', status: 'blocked' })).status).toBe(
			200
		);
		expect(
			(await cloud.local(path, 'PATCH', { status: 'done', append_note: 'Cloud finished' })).status
		).toBe(200);
		await Promise.all(spokes.map((spoke) => spoke.sync.push()));
		await Promise.all(spokes.map((spoke) => spoke.sync.pull()));
		await assertConverged(spokes, hub, id);
		const intruder = createSpoke(
			'dcnuc3',
			'wrong-secret-00000000000000000000000',
			hub.origin,
			1_765_900_050_000
		);
		try {
			await expect(intruder.sync.pull()).rejects.toThrow('Tracker signed sync request failed');
		} finally {
			intruder.database.close();
		}
	} finally {
		for (const spoke of spokes) spoke.database.close();
		await hub.stop();
	}
});

test('MOCK Duet pulls the task, alerts Chief of Staff and reads the thread reply', async () => {
	const secret = 'synthetic-fixture'.repeat(3);
	const sink = await fakeHttpsSink({ mock: true });
	const options = chiefHubOptions(sink.url, { digestIntervalMs: 60000 });
	const hub = await startHubWorker({
		...options,
		syncSecret: '',
		nodeSecrets: { ...options.nodeSecrets, TRACKER_NODE_SECRET_CLAUDE_CLOUD: secret }
	});
	const chief = createSpoke('dcnuc3', chiefTestTokens.spokeSecret, hub.origin, 1765900000000);
	const cloud = createSpoke('claude-cloud', secret, hub.origin, 1765900001000);
	try {
		const created = await chief.local('/items', 'POST', { title: 'Duet proof' });
		const { id } = (await created.json()) as { id: string };
		await chief.sync.push();
		await cloud.sync.pull();
		const path = '/items/' + id;
		expect((await cloud.local(path)).status).toBe(200);
		expect(
			(await cloud.local(path + '/alert', 'POST', { text: 'Confirm the test task' })).status
		).toBe(200);
		expect(await cloud.sync.push()).toBe(1);
		await chief.sync.pull();
		const thread = await (await chief.local(path)).text();
		const message = thread.match(
			/Hub message ([a-z0-9]{10}-[a-f0-9]{8}) to Chief of Staff: Confirm the test task/
		);
		if (!message) throw new Error('Missing cloud alert');
		await chiefTestClient(hub).owner('chief', 'worker', 0);
		await sink.waitForEffects(1);
		expect(sink.effects[0].body.event).toBe('hub_message');
		expect(JSON.stringify(sink.effects[0].body)).toContain(message[1]);
		expect(
			(await chief.local('/messages/' + message[1] + '/reply', 'POST', { text: 'Task confirmed' }))
				.ok
		).toBe(true);
		await chief.sync.push();
		await cloud.sync.pull();
		expect(await (await cloud.local(path)).text()).toContain(
			'Reply to Hub message ' + message[1] + ': Task confirmed'
		);
	} finally {
		chief.database.close();
		cloud.database.close();
		await hub.stop();
		await sink.stop();
	}
});

test('a malformed task batch never gets a successful receipt or advances the cursor', async () => {
	const node = 'dcnuc3';
	const secret = chiefTestTokens.spokeSecret;
	const hub = await startHubWorker({
		node: 'cloudflare-hub',
		dbId: 'cf-hub-db-1',
		syncSecret: '',
		nodeSecrets: { [nodeSecretEnvKey(node)]: secret }
	});
	try {
		const send = (ops: unknown) =>
			hub.send({
				method: 'POST',
				path: '/sync/push',
				node,
				secret,
				text: JSON.stringify({ node, ops })
			});
		for (const invalid of [{}, null, 'wrong', undefined]) {
			expect((await send(invalid)).status).toBe(400);
		}
		expect((await send([])).status).toBe(200);
		const page = await chiefTestClient(hub).spoke('GET', '/sync/pull?since=0');
		expect(page).toMatchObject({ ops: [], last: 0, max: 0 });
	} finally {
		await hub.stop();
	}
});
