import { expect, test } from 'vitest';
import { chiefHubOptions, chiefTestClient, fakeHttpsSink } from './support/fakeHttpsSink';
import { startHubWorker } from './support/hubWorkerFixture';

function flagged(seq: number) {
	const hlc = `${String(1700000000000 + seq).padStart(15, '0')}-000000-dcnuc3`;
	const fields = { title: `Item ${seq}`, status: 'open', needs_daniel: 1 };
	return { op_id: hlc, item_id: `item-${seq}`, fields, hlc, node: 'dcnuc3' };
}

test('counts sent, unacknowledged and own-key acknowledged decisions without holding any', async () => {
	const sink = await fakeHttpsSink({ mock: true });
	const hub = await startHubWorker(chiefHubOptions(sink.url, { digestIntervalMs: 3_600_000 }));
	const client = chiefTestClient(hub);
	const status = () => client.spoke<Record<string, number>>('GET', '/sync/chief/status');
	const sharedAck = (ids: string[]) =>
		hub.send({
			method: 'POST',
			path: '/sync/chief/ack',
			node: 'unkeyed',
			text: JSON.stringify({ ids })
		});
	try {
		await client.spoke('POST', '/sync/push', { node: 'dcnuc3', ops: [1, 2, 3].map(flagged) });
		await client.owner('chief', 'worker', 0);
		await sink.waitForEffects(3, 3000);
		await client.spoke('POST', '/sync/chief/tick', {});
		// Nothing was acknowledged, and every webhook row is still sent.
		const waiting = await status();
		expect(waiting).toMatchObject({ pending_outbox: 0, own_key_acks: 0, shared_key_acks: 0 });
		expect(waiting.sent_unacked).toBe(waiting.sent_outbox);
		const { items } = await client.spoke<{ items: Array<{ id: string }> }>(
			'GET',
			'/sync/chief/pickup'
		);
		const [first, second] = items.map(({ id }) => id);
		await client.spoke('POST', '/sync/chief/ack', { ids: [first] });
		expect(await (await sharedAck([second])).json()).toEqual({ ok: true, acked: 1 });
		const acked = { own_key_acks: 1, shared_key_acks: 1, sent_unacked: waiting.sent_outbox - 2 };
		expect(await status()).toMatchObject(acked);
		// A repeated acknowledgement keeps the first answer.
		expect(await (await sharedAck([first])).json()).toEqual({ ok: true, acked: 0 });
		expect(await status()).toMatchObject({ ...acked, sent_outbox: waiting.sent_outbox });
	} finally {
		await hub.stop();
		await sink.stop();
	}
});
