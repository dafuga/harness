import { expect, test } from 'vitest';
import { chiefHubOptions, chiefTestClient, fakeHttpsSink } from './support/fakeHttpsSink';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

const dayMs = 86_400_000;

/** A synthetic Chief inbox on a live Worker; ages are in days, null means not acknowledged. */
async function startInbox() {
	const sink = await fakeHttpsSink({ mock: true });
	const hub = await startHubWorker(chiefHubOptions(sink.url, { digestIntervalMs: 3_600_000 }));
	const client = chiefTestClient(hub);
	await client.spoke('GET', '/sync/chief/status');
	return {
		hub,
		client,
		tick: () => client.spoke('POST', '/sync/chief/tick', {}),
		add: (id: string, created: number, acked: number | null) => addRow(hub, id, created, acked),
		nextDay: () =>
			hub.query("UPDATE chief_state SET v = ? WHERE k = 'inbox_pruned_at'", Date.now() - dayMs),
		inbox: () => ids(hub, 'chief_inbox'),
		keys: () => ids(hub, 'chief_ack_keys'),
		stop: async () => {
			await hub.stop();
			await sink.stop();
		}
	};
}

async function addRow(hub: HubWorkerFixture, id: string, created: number, acked: number | null) {
	const at = (days: number) => Date.now() - days * dayMs;
	await hub.query(
		"INSERT INTO chief_inbox VALUES (?, 'hub_message', NULL, '{}', ?, ?, ?)",
		id,
		at(created),
		acked === null ? null : at(acked),
		acked === null ? null : 'dcnuc3'
	);
	if (acked !== null) await hub.query('INSERT INTO chief_ack_keys VALUES (?, 1)', id);
}

async function ids(hub: HubWorkerFixture, table: 'chief_inbox' | 'chief_ack_keys') {
	const rows = await hub.query<{ id: string }>(`SELECT id FROM ${table} ORDER BY id`);
	return rows.map(({ id }) => id);
}

test('removes inbox rows acknowledged over 90 days ago together with their key rows', async () => {
	const chief = await startInbox();
	try {
		await chief.add('acked-91', 91, 91);
		await chief.client.owner('chief', 'worker', 0);
		await chief.tick();
		expect(await chief.inbox()).toEqual([]);
		expect(await chief.keys()).toEqual([]);
	} finally {
		await chief.stop();
	}
});

test('keeps unacknowledged rows of any age and rows acknowledged within 90 days', async () => {
	const chief = await startInbox();
	try {
		await chief.add('acked-89', 300, 89);
		await chief.add('acked-91', 300, 91);
		await chief.add('waiting-200', 200, null);
		await chief.client.owner('chief', 'worker', 0);
		await chief.tick();
		expect(await chief.inbox()).toEqual(['acked-89', 'waiting-200']);
		expect(await chief.keys()).toEqual(['acked-89']);
	} finally {
		await chief.stop();
	}
});

test('prunes once a day, only while the Worker owns the job, and never re-creates an alert', async () => {
	const chief = await startInbox();
	const hlc = '001700000000001-000000-dcnuc3';
	const fields = { title: 'Synthetic', status: 'open', needs_daniel: 1 };
	const alert = `alert|needs_daniel|item-1|${hlc}`;
	try {
		await chief.add('acked-early', 91, 91);
		await chief.tick();
		expect(await chief.inbox()).toEqual(['acked-early']);
		await chief.client.spoke('POST', '/sync/push', {
			node: 'dcnuc3',
			ops: [{ op_id: hlc, item_id: 'item-1', fields, hlc, node: 'dcnuc3' }]
		});
		await chief.client.owner('chief', 'worker', 0);
		await chief.tick();
		expect(await chief.inbox()).toEqual([alert]);
		await chief.client.spoke('POST', '/sync/chief/ack', { ids: [alert] });
		await chief.hub.query('UPDATE chief_inbox SET acked_at = ?', Date.now() - 91 * dayMs);
		await chief.tick();
		expect(await chief.inbox()).toEqual([alert]);
		await chief.nextDay();
		await chief.tick();
		expect(await chief.inbox()).toEqual([]);
		expect(await chief.keys()).toEqual([]);
		await chief.nextDay();
		await chief.tick();
		expect(await chief.inbox()).toEqual([]);
	} finally {
		await chief.stop();
	}
});
