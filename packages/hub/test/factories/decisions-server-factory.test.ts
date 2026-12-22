import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import {
	secretFingerprint,
	TrackerSyncAuth
} from '../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import { ChiefAlertsService } from '../../../tracker-hub/src/lib/projects-sessions/chief/ChiefAlertsService';
import { JobFence } from '../../../tracker-hub/src/lib/projects-sessions/store/jobFence';
import { initializeTrackerHub } from '../../../tracker-hub/src/lib/projects-sessions/store/trackerHubSchema';
import {
	DecisionsServerFactory,
	type DecisionDeliveryReceipt
} from '../../src/lib/factories/DecisionsServerFactory';

const NOW = 1_766_000_000_000;
const KEY = 'synthetic-decisions-hmac-key-32b!';
const OTHER_KEY = 'synthetic-second-computer-key-32!';

function makeStorage() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const sql = {
		exec(query: string, ...args: unknown[]) {
			if (!args.length && /^\s*(?:CREATE|INSERT|UPDATE)\b/i.test(query)) {
				db.exec(query);
				return { toArray: () => [], one: () => ({ n: 0 }) };
			}
			const rows = db.prepare(query).all(...(args as never[]));
			return { toArray: () => rows, one: () => rows[0] };
		}
	};
	let alarm: number | null = null;
	const storage = {
		sql,
		transactionSync: <T>(fn: () => T) => fn(),
		getAlarm: async () => alarm,
		setAlarm: async (at: number) => {
			alarm = at;
		}
	} as unknown as DurableObjectStorage;
	initializeTrackerHub(storage, 'decisions-test-db', NOW);
	return { db, storage };
}

function makeFixture(owner: 'worker' | 'mac' | 'off' = 'worker') {
	const { db, storage } = makeStorage();
	const auth = new TrackerSyncAuth(KEY);
	const fence = new JobFence(storage, () => NOW);
	if (owner !== 'off') fence.select({ job: 'chief', owner, generation: 0 });
	const chief = new ChiefAlertsService({
		storage,
		node: 'dcnuc3',
		now: () => NOW,
		config: { digestIntervalMs: 60_000, retryMs: 5_000, timeoutMs: 2_000 },
		fetchImpl: async () => new Response('ok', { status: 200 })
	});
	const revoked = new Set<string>();
	const keys = {
		authFor: (peer: string) => {
			const secret = peer === 'dcnuc3' ? KEY : OTHER_KEY;
			return { auth: new TrackerSyncAuth(secret), scoped: true, secret };
		},
		isRevoked: (key: string) => revoked.has(key)
	};
	const factory = new DecisionsServerFactory({
		chief,
		...keys,
		allowedPeers: ['dcnuc3', 'daniel-primary-mbp'],
		now: () => NOW
	});
	db.prepare(
		'INSERT INTO chief_inbox(id, kind, item_id, payload, created_at) VALUES (?, ?, ?, ?, ?)'
	).run('row-1', 'needs_daniel', 'task-1', JSON.stringify({ title: 'Approve cutover' }), NOW);
	const call = async (
		method: string,
		pathAndQuery: string,
		peer: string,
		opts: { body?: string; sig?: string } = {}
	) => {
		const body = opts.body ?? '';
		const authorization =
			opts.sig ?? (await auth.authorizationHeader({ method, pathAndQuery, body }, NOW));
		const request = new Request(`https://hub.example.test${pathAndQuery}`, {
			method,
			headers: { authorization, 'content-type': 'application/json' },
			...(method === 'GET' ? {} : { body })
		});
		return factory.serve({ request, peer, body });
	};
	return { factory, auth, call, chief, revoked, keys };
}

async function signReceipt(
	auth: TrackerSyncAuth,
	payload: Omit<DecisionDeliveryReceipt, 'authorization'>,
	at = NOW
): Promise<DecisionDeliveryReceipt> {
	const body = JSON.stringify({
		idempotencyKey: payload.idempotencyKey,
		node: payload.node,
		generation: payload.generation,
		status: payload.status,
		...(payload.webhookUrl !== undefined ? { webhookUrl: payload.webhookUrl } : {})
	});
	const authorization = await auth.authorizationHeader(
		{ method: 'POST', pathAndQuery: '/sync/chief/receipt', body },
		at
	);
	return { ...payload, authorization };
}

test('rejects unknown routes, foreign peers, bad HMAC, and malformed ack IDs', async () => {
	const { call } = makeFixture();
	expect((await call('GET', '/sync/chief/unknown', 'dcnuc3')).status).toBe(404);
	expect((await call('GET', '/sync/chief/pickup', 'rogue-peer')).status).toBe(403);
	expect(
		(await call('GET', '/sync/chief/pickup', 'dcnuc3', { sig: 'TrackerHMAC ts=0,sig=00' })).status
	).toBe(401);
	for (const body of ['{}', '{"ids":[]}', '{"ids":[" "]}', '{"ids":["a","a"]}', 'not-json']) {
		const res = await call('POST', '/sync/chief/ack', 'dcnuc3', { body });
		expect(res.status, body).toBe(400);
		expect(res.headers.get('cache-control')).toContain('no-store');
		expect(res.headers.get('x-content-type-options')).toBe('nosniff');
	}
});

test('routes pickup and ack through tracker-hub chief contracts and reports held when paused or fenced', async () => {
	const worker = makeFixture('worker');
	const pickup = await worker.call('GET', '/sync/chief/pickup?limit=10', 'dcnuc3');
	expect(pickup.status).toBe(200);
	expect(await pickup.json()).toMatchObject({
		ok: true,
		items: [{ id: 'row-1', item_id: 'task-1' }]
	});
	const ack = await worker.call('POST', '/sync/chief/ack', 'dcnuc3', { body: '{"ids":["row-1"]}' });
	expect(await ack.json()).toEqual({ ok: true, acked: 1 });
	await worker.call('POST', '/sync/chief/pause', 'dcnuc3', { body: '{}' });
	const pausedTick = await worker.call('POST', '/sync/chief/tick', 'dcnuc3', { body: '{}' });
	expect(await pausedTick.json()).toMatchObject({ ok: true, held: true, paused: true });

	const macOwned = makeFixture('mac');
	const fencedTick = await macOwned.call('POST', '/sync/chief/tick', 'dcnuc3', { body: '{}' });
	expect(await fencedTick.json()).toMatchObject({ ok: true, ran: false, held: true, owner: 'mac' });
});

test('verifies signed delivery receipts and rejects missing, tampered, stale, mismatched, or unsafe receipts', async () => {
	const { factory, auth } = makeFixture('worker');
	const expected = { rowId: 'row-1', node: 'dcnuc3', generation: 1 };
	const valid = await signReceipt(auth, {
		idempotencyKey: 'row-1',
		node: 'dcnuc3',
		generation: 1,
		status: 'sent',
		webhookUrl: 'https://hooks.example.test/chief'
	});
	expect(await factory.verifyDeliveryReceipt(valid, expected)).toEqual({
		ok: true,
		state: 'sent',
		status: 200,
		rowId: 'row-1',
		generation: 1,
		verified: true
	});
	expect((await factory.verifyDeliveryReceipt(null, expected)).status).toBe(400);
	const unsafe = await signReceipt(auth, {
		idempotencyKey: 'row-1',
		node: 'dcnuc3',
		generation: 1,
		status: 'sent',
		webhookUrl: 'http://evil.example.test/hook'
	});
	expect((await factory.verifyDeliveryReceipt(unsafe, expected)).status).toBe(400);
	const wrongRow = await signReceipt(auth, {
		idempotencyKey: 'row-2',
		node: 'dcnuc3',
		generation: 1,
		status: 'sent'
	});
	expect((await factory.verifyDeliveryReceipt(wrongRow, expected)).status).toBe(409);
	const staleGen = await signReceipt(auth, {
		idempotencyKey: 'row-1',
		node: 'dcnuc3',
		generation: 0,
		status: 'sent'
	});
	expect((await factory.verifyDeliveryReceipt(staleGen, expected)).error).toBe(
		'stale fence generation'
	);
	// Signature before fields: a wrong one is 401 even when the fields are wrong too.
	const forged = { ...valid, authorization: 'TrackerHMAC ts=0,sig=00', idempotencyKey: 'row-9' };
	expect((await factory.verifyDeliveryReceipt(forged, expected)).status).toBe(401);
	const tampered = { ...valid, status: 'failed' as const };
	expect((await factory.verifyDeliveryReceipt(tampered, expected)).status).toBe(401);
	const expired = await signReceipt(
		auth,
		{ idempotencyKey: 'row-1', node: 'dcnuc3', generation: 1, status: 'sent' },
		NOW - 10 * 60_000
	);
	expect((await factory.verifyDeliveryReceipt(expired, expected)).status).toBe(401);
});

const routes = [
	['GET', '/sync/chief/pickup'],
	['POST', '/sync/chief/ack'],
	['GET', '/sync/chief/status'],
	['POST', '/sync/chief/pause'],
	['POST', '/sync/chief/resume'],
	['POST', '/sync/chief/tick']
] as const;

test('a cancelled key is refused on every route, and another computer still works', async () => {
	const { call, revoked } = makeFixture();
	revoked.add(await secretFingerprint(KEY));
	for (const [method, path] of routes)
		expect((await call(method, path, 'dcnuc3', { body: '' })).status, path).toBe(401);
	const request = { method: 'GET', pathAndQuery: '/sync/chief/status', body: '' };
	const sig = await new TrackerSyncAuth(OTHER_KEY).authorizationHeader(request, NOW);
	expect((await call('GET', '/sync/chief/status', 'daniel-primary-mbp', { sig })).status).toBe(200);
});

test("one computer's signature is refused under another computer's name", async () => {
	const { call } = makeFixture();
	expect((await call('GET', '/sync/chief/status', 'daniel-primary-mbp')).status).toBe(401);
});

test('a key cancelled while the answer is on its way gets no answer', async () => {
	const { call, revoked } = makeFixture();
	let asked = 0;
	revoked.has = () => (asked += 1) > 1;
	const response = await call('GET', '/sync/chief/pickup', 'dcnuc3');
	expect([response.status, await response.json()]).toEqual([401, { error: 'unauthorized' }]);
	expect(asked).toBe(2);
});
