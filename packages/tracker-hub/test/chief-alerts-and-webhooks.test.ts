import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import {
	chiefHubOptions,
	chiefTestClient,
	chiefTestTokens,
	fakeHttpsSink,
	type FakeHttpsSink,
	type FakeSinkOutcome
} from './support/fakeHttpsSink';
import { startHubWorker, type HubWorkerFixture } from './support/hubWorkerFixture';

function op(seq: number, itemId: string, fields: Record<string, unknown>) {
	const hlc = `${String(1700000000000 + seq).padStart(15, '0')}-000000-dcnuc3`;
	return { op_id: hlc, item_id: itemId, fields, hlc, node: 'dcnuc3' };
}

async function assertMacRaceAndForwardHandoff(hub: HubWorkerFixture, sink: FakeHttpsSink) {
	const client = chiefTestClient(hub);
	const db = { db_id: 'b3-synthetic-db', cursor: 0 };
	expect(await client.owner('chief', 'mac', 0)).toMatchObject({ allowed: true, generation: 1 });
	expect(await client.owner('reminders', 'mac', 0)).toMatchObject({ allowed: true, generation: 1 });
	const acq = { action: 'acquire', owner: 'mac-proc-1', generation: 1, operation: 'acq-1', ...db };
	expect(await client.macFence({ job: 'chief', ...acq })).toMatchObject({
		allowed: true,
		generation: 2
	});
	expect(await client.macFence({ job: 'reminders', ...acq })).toMatchObject({
		allowed: true,
		generation: 2
	});
	expect(
		await client.macFence({ job: 'chief', ...acq, owner: 'mac-proc-2', generation: 2 })
	).toMatchObject({ allowed: false });
	expect(await client.owner('chief', 'worker', 2)).toMatchObject({ allowed: false });
	expect(await client.spoke('POST', '/sync/chief/tick', { force_digest: true })).toMatchObject({
		ran: false,
		delivered: 0
	});
	expect(sink.effects).toHaveLength(0);
	const rel = { action: 'release', owner: 'mac-proc-1', generation: 2, operation: 'rel-1' };
	expect(await client.macFence({ job: 'chief', ...rel })).toMatchObject({
		allowed: true,
		generation: 2,
		expiresAt: 0
	});
	expect(await client.owner('chief', 'off', 2)).toMatchObject({ allowed: true, generation: 3 });
	expect(await client.owner('chief', 'worker', 3)).toMatchObject({ allowed: true, generation: 4 });
	const rec = {
		action: 'record',
		owner: 'mac-proc-1',
		generation: 2,
		operation: 'stale',
		result: 'old'
	};
	expect(await client.macFence({ job: 'chief', ...rec })).toMatchObject({ allowed: false });
}

test('production refuses the Chief fake webhook sink before setup', async () => {
	vi.stubEnv('NODE_ENV', 'production');
	try {
		await expect(fakeHttpsSink({ mock: true })).rejects.toThrow('requires Vitest');
	} finally {
		vi.unstubAllEnvs();
	}
});

test('triggers synthetic alerts and scheduled digest with Mac offline, plus authenticated pickup', async () => {
	const sink = await fakeHttpsSink({ mock: true });
	const hub = await startHubWorker(chiefHubOptions(sink.url, { digestIntervalMs: 1000 }));
	const client = chiefTestClient(hub);
	try {
		const alerts = [
			op(1, 'item-flag', { title: 'Approve cutover', status: 'open', needs_daniel: 1 }),
			op(2, 'item-wait', { title: 'Blocked', status: 'blocked', blocked_reason: 'waiting on CoS' }),
			op(3, 'item-done', { title: 'Finished', status: 'done', agent: 'cos' }),
			op(4, 'item-msg', { title: 'Thread', status: 'open', 'note+': '[hub-message:cos:m1] Ping' })
		];
		await client.spoke('POST', '/sync/push', { node: 'dcnuc3', ops: alerts });
		expect(await client.owner('chief', 'worker', 0)).toMatchObject({
			allowed: true,
			generation: 1
		});
		// The ownership alarm consumes the queued alerts. A manual tick must only replay.
		await sink.waitForEffects(4, 3000);
		const replay = await client.spoke('POST', '/sync/chief/tick', {});
		expect(replay).toMatchObject({ ok: true, ran: true, enqueued: 0, delivered: 0, failed: 0 });
		await sink.waitForEffects(5, 3000);
		expect(sink.effects.map((e) => e.body.event)).toEqual([
			'blocked',
			'done',
			'hub_message',
			'needs_daniel',
			'digest'
		]);
		expect(
			sink.effects.every((e) => e.authorization === `Bearer ${chiefTestTokens.webhookBearer}`)
		).toBe(true);
		expect(sink.logs.every((line) => line.startsWith('[MOCK]'))).toBe(true);
		expect((await hub.fetch('/sync/chief/pickup')).status).toBe(401);
		const pickup = await client.spoke<{ items: Array<{ id: string }> }>(
			'GET',
			'/sync/chief/pickup'
		);
		expect(pickup.items).toHaveLength(5);
		expect(
			await client.spoke('POST', '/sync/chief/ack', { ids: pickup.items.map((i) => i.id) })
		).toEqual({ ok: true, acked: 5 });
		expect(
			(await client.spoke<{ items: unknown[] }>('GET', '/sync/chief/pickup')).items
		).toHaveLength(0);
	} finally {
		await hub.stop();
		await sink.stop();
	}
});

test.each<FakeSinkOutcome>(['outage', 'timeout', 'lost-ack'])(
	'delivers strictly one effect per ID across %s, retry, and DO restart',
	async (outcome) => {
		const persistPath = mkdtempSync(join(tmpdir(), 'tracker-b3-'));
		const sink = await fakeHttpsSink({ mock: true });
		const opts = chiefHubOptions(sink.url, { persistPath, digestIntervalMs: 60_000 });
		let hub = await startHubWorker(opts);
		try {
			let client = chiefTestClient(hub);
			expect(await client.owner('chief', 'worker', 0)).toMatchObject({
				allowed: true,
				generation: 1
			});
			sink.setOutcome(outcome);
			const ops = [op(10, 'item-retry', { title: 'Retry alert', status: 'open', needs_daniel: 1 })];
			await client.spoke('POST', '/sync/push', { node: 'dcnuc3', ops });
			await client.spoke('POST', '/sync/chief/tick', {});
			expect(await client.spoke('GET', '/sync/chief/status')).toMatchObject({
				pending_outbox: 1,
				sent_outbox: 0
			});
			expect(sink.calls.length).toBeGreaterThanOrEqual(1);
			expect(sink.effects).toHaveLength(outcome === 'lost-ack' ? 1 : 0);
			await hub.stop();
			sink.setOutcome('online');
			await new Promise((resolve) => setTimeout(resolve, 140));
			hub = await startHubWorker(opts);
			client = chiefTestClient(hub);
			await client.spoke('POST', '/sync/chief/tick', {});
			await sink.waitForEffects(1, 3000);
			expect(await client.spoke('GET', '/sync/chief/status')).toMatchObject({
				pending_outbox: 0,
				sent_outbox: 1
			});
			expect(sink.calls.length).toBeGreaterThanOrEqual(2);
			expect(new Set(sink.calls.map((c) => c.id)).size).toBe(1);
			expect(sink.effects).toHaveLength(1);
		} finally {
			await hub.stop();
			await sink.stop();
			rmSync(persistPath, { recursive: true, force: true });
		}
	}
);

test('fences Mac vs Worker race, rejects stale leases, keeps unrelated Mac jobs, and proves reverse handoff', async () => {
	const sink = await fakeHttpsSink({ mock: true });
	const hub = await startHubWorker(chiefHubOptions(sink.url, { digestIntervalMs: 60_000 }));
	const client = chiefTestClient(hub);
	try {
		await assertMacRaceAndForwardHandoff(hub, sink);
		expect(await client.spoke('POST', '/sync/chief/tick', { force_digest: true })).toMatchObject({
			ran: true,
			generation: 4,
			delivered: 1
		});
		const db = { db_id: 'b3-synthetic-db', cursor: 0 };
		const renew = { action: 'renew', owner: 'mac-proc-1', generation: 2, operation: 'renew-1' };
		expect(await client.macFence({ job: 'reminders', ...renew, ...db })).toMatchObject({
			allowed: true,
			generation: 2
		});
		expect(await client.owner('chief', 'off', 4)).toMatchObject({ allowed: true, generation: 5 });
		expect(await client.owner('chief', 'mac', 5)).toMatchObject({ allowed: true, generation: 6 });
		const acq3 = { action: 'acquire', owner: 'mac-proc-3', generation: 6, operation: 'acq-3' };
		expect(await client.macFence({ job: 'chief', ...acq3, ...db })).toMatchObject({
			allowed: true,
			generation: 7
		});
		expect(await client.spoke('POST', '/sync/chief/tick', { force_digest: true })).toMatchObject({
			ran: false,
			generation: 7,
			delivered: 0
		});
		expect(sink.effects).toHaveLength(1);
	} finally {
		await hub.stop();
		await sink.stop();
	}
});
