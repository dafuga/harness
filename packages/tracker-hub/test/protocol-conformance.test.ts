import { expect, test } from 'vitest';
import { startHubWorker } from './support/hubWorkerFixture';

const operation = {
	op_id: 'spoke:1',
	item_id: 'item-1',
	fields: { title: 'Fixture task', status: 'open' },
	hlc: '001700000000000-000000-fixture-spoke',
	node: 'fixture-spoke'
};

async function expectJson(response: Response, status: number, expected: unknown) {
	expect(response.status).toBe(status);
	expect(response.headers.get('content-type')).toBe('application/json');
	expect(await response.json()).toEqual(expected);
}

function pullPage(ops: unknown[], last: number, max: number) {
	return { ops, last, max, db_id: 'fixture-db', hub: 'fixture-hub' };
}

test('push receipt, duplicate retry, bounded pull, and rewind match TrackerHubSyncService', async () => {
	const hub = await startHubWorker({ node: 'fixture-hub', dbId: 'fixture-db' });
	try {
		const next = { ...operation, op_id: 'spoke:2', seq: 80 };
		const push = {
			method: 'POST' as const,
			path: '/sync/push',
			text: JSON.stringify({ node: 'relay', ops: [operation, next] })
		};
		await expectJson(await hub.send(push), 200, {
			ok: true,
			applied: 2,
			db_id: 'fixture-db',
			last: 2
		});
		await expectJson(await hub.send(push), 200, {
			ok: true,
			applied: 0,
			db_id: 'fixture-db',
			last: 2
		});
		await expectJson(
			await hub.send({ method: 'GET', path: '/sync/pull?since=0&limit=1&wait=60' }),
			200,
			pullPage([{ ...operation, seq: 1 }], 1, 2)
		);
		await expectJson(
			await hub.send({ method: 'GET', path: '/sync/pull?since=1&limit=9999' }),
			200,
			pullPage([{ ...next, seq: 2 }], 2, 2)
		);
		await expectJson(
			await hub.send({ method: 'GET', path: '/sync/pull?since=90&wait=60' }),
			200,
			pullPage([], 2, 2)
		);
		await expectJson(
			await hub.send({ method: 'GET', path: '/sync/pull??since=90' }),
			200,
			pullPage(
				[
					{ ...operation, seq: 1 },
					{ ...next, seq: 2 }
				],
				2,
				2
			)
		);
	} finally {
		await hub.stop();
	}
});

test('health endpoints and due permit routes conform to the hub protocol', async () => {
	const hub = await startHubWorker({ node: 'fixture-hub', dbId: 'fixture-db' });
	try {
		await expectJson(await hub.fetch('/health'), 200, { ok: true, service: 'tracker-hub' });
		await expectJson(await hub.send({ method: 'GET', path: '/sync/health', node: null }), 200, {
			ok: true,
			hub: 'fixture-hub',
			db_id: 'fixture-db',
			max: 0
		});
		await expectJson(await hub.send({ method: 'POST', path: '/sync/health', text: '{}' }), 404, {
			error: 'not found'
		});
		await expectJson(
			await hub.send({
				method: 'POST',
				path: '/sync/permit-due',
				text: '{"id":"item-1","token":"tok"}'
			}),
			200,
			{ allowed: false }
		);
		await expectJson(
			await hub.send({ method: 'POST', path: '/sync/permit-automatic', text: '{}' }),
			200,
			{ allowed: false }
		);
	} finally {
		await hub.stop();
	}
});

test('machine telemetry attributes samples and runs to the sender and returns fleet data', async () => {
	const hub = await startHubWorker({ node: 'fixture-hub', dbId: 'fixture-db' });
	try {
		const sample = { node: 'payload-node', at: '2026-12-17T00:00:00Z', cpu_count: 4 };
		await expectJson(
			await hub.send({
				method: 'POST',
				path: '/sync/machine',
				node: 'dcnuc3',
				text: JSON.stringify({ sample, runs: [{ id: 'run-1', result: 'done' }] })
			}),
			200,
			{ ok: true, machines: [{ ...sample, node: 'dcnuc3' }], run_history: [] }
		);
		await expectJson(
			await hub.send({ method: 'POST', path: '/sync/machine', node: 'harbor-mbp-2', text: '{}' }),
			200,
			{
				ok: true,
				machines: [{ ...sample, node: 'dcnuc3' }],
				run_history: [{ id: 'run-1', result: 'done', node: 'dcnuc3' }]
			}
		);
	} finally {
		await hub.stop();
	}
});

test('long-poll pull wakes immediately when a concurrent push commits', async () => {
	const hub = await startHubWorker({ node: 'fixture-hub', dbId: 'fixture-db' });
	try {
		const pullPromise = hub.send({ method: 'GET', path: '/sync/pull?since=0&wait=5' });
		await new Promise((resolve) => setTimeout(resolve, 60));
		const pushResponse = await hub.send({
			method: 'POST',
			path: '/sync/push',
			text: JSON.stringify({ node: 'fixture-spoke', ops: [operation] })
		});
		expect(pushResponse.status).toBe(200);
		await expectJson(await pullPromise, 200, {
			ops: [{ ...operation, seq: 1 }],
			last: 1,
			max: 1,
			db_id: 'fixture-db',
			hub: 'fixture-hub'
		});
	} finally {
		await hub.stop();
	}
});
