import { phaseFiveFixture } from './support/phaseFiveFixture';
import { expect, test, vi } from 'vitest';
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

const providers = vi.hoisted(() =>
	vi.fn(() => {
		throw new Error('Real notification provider');
	})
);
vi.mock(
	'../../../src/services/projects-sessions/tracker-node-service/trackerNodeNotifications',
	() => ({
		trackerNodeNotifications: providers
	})
);

test('production refuses the Phase 5 mock switch before setup', () => {
	vi.stubEnv('NODE_ENV', 'production');
	try {
		expect(() => phaseFiveFixture({ mock: true })).toThrow('requires Vitest');
	} finally {
		vi.unstubAllEnvs();
	}
});

test.each(['online', 'outage', 'lost-ack'] as const)(
	'MOCK delivery across restart with %s',
	async (outcome) => {
		const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('External delivery'));
		try {
			const f = phaseFiveFixture({ mock: true });
			f.setOutcome(outcome);
			f.service.enqueue({ kind: 'autolaunch', key: 'fixture-summary', payload: {} });
			await f.service.tick();
			expect(f.calls).toHaveLength(1);
			expect(f.effects).toHaveLength(outcome === 'outage' ? 0 : 1);
			const due = f.now() + 30_000;
			f.setOutcome('online');
			f.at(due - 1);
			await f.restart().tick();
			expect(f.calls).toHaveLength(1);
			f.at(due);
			await f.restart().tick();
			expect(f.calls.map((call) => call.id)).toEqual(
				Array(outcome === 'online' ? 1 : 2).fill(f.calls[0].id)
			);
			expect(f.queue.read().outbox.get('fixture-summary')?.status).toBe('sent');
			await f.restart().tick();
			expect(f.calls).toHaveLength(outcome === 'online' ? 1 : 2);
			expect(f.effects).toHaveLength(1);
			expect(f.logs).toContain('[MOCK] Tracker http ' + outcome);
			expect(f.logs.every((line) => line.startsWith('[MOCK]'))).toBe(true);
			expect(network).not.toHaveBeenCalled();
			expect(providers).not.toHaveBeenCalled();
		} finally {
			network.mockRestore();
		}
	}
);

test('numeric run replays update once per machine without scanning archived copies', async () => {
	const hub = await startHubWorker({});
	const report = (node: string, runs: unknown[]) =>
		hub.send({ method: 'POST', path: '/sync/machine', node, text: JSON.stringify({ runs }) });
	try {
		const runs = Array.from({ length: 5000 }, (_, i) => ({
			id: 5000 - i,
			state: 'running',
			detail: 'a'.repeat(800)
		}));
		for (let i = 0; i < 2; i++) expect((await report('alpha', runs)).status).toBe(200);
		expect(await hub.query('SELECT count(*) n FROM runs')).toEqual([{ n: 5000 }]);
		await report('beta', [{ id: 5000, state: 'queued' }]);
		const reply = await report('alpha', [{ id: 5000, state: 'finished' }]);
		expect((await reply.json()).run_history).toEqual([{ node: 'beta', id: 5000, state: 'queued' }]);
		const history = (await (await report('beta', [])).json()).run_history;
		expect(history).toHaveLength(200);
		expect(history[0]).toEqual({ node: 'alpha', id: 5000, state: 'finished' });
		expect(await hub.query('SELECT count(*) n FROM runs')).toEqual([{ n: 5001 }]);
	} finally {
		await hub.stop();
	}
});
