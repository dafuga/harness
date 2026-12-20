import { DatabaseSync } from 'node:sqlite';
import { expect, onTestFinished, test } from 'vitest';
import { TrackerSyncAuth } from '../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	ModelStatusFenceStore,
	ModelStatusSqlStore
} from '../../../tracker-hub/src/lib/projects-sessions/model-status';
import {
	ModelsServerFactory,
	type ModelPolicyReceipt
} from '../../src/lib/factories/ModelsServerFactory';

const NOW = 1_766_000_000_000;
const KEY = 'synthetic-models-hmac-key-32byte!';
const ADMIN = 'synthetic-models-admin-token-32b!';

function makeFixture() {
	let now = NOW;
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	const sql = {
		exec(query: string, ...args: unknown[]) {
			if (!args.length && /^\s*CREATE\b/i.test(query)) {
				db.exec(query);
				return { toArray: () => [], one: () => ({ n: 0 }) };
			}
			const rows = db.prepare(query).all(...(args as never[]));
			return { toArray: () => rows, one: () => rows[0] };
		}
	};
	const storage = {
		sql,
		transactionSync: <T>(fn: () => T) => fn()
	} as unknown as DurableObjectStorage;
	const store = new ModelStatusSqlStore(storage, () => now);
	const fence = new ModelStatusFenceStore(storage, { now: () => now });
	fence.switchOwner({ job: 'model-status', owner: 'worker', generation: 0 });
	const auth = new TrackerSyncAuth(KEY);
	const factory = new ModelsServerFactory({
		store,
		fence,
		dbId: 'db-models',
		maxSeq: () => 0,
		now: () => now,
		macNode: 'daniel-primary-mbp',
		ingestNodes: ['dcnuc3'],
		auth,
		adminToken: ADMIN
	});
	const call = async (
		method: string,
		path: string,
		peer: string,
		opts: { payload?: unknown; authHdr?: string } = {}
	) => {
		const body = opts.payload === undefined ? '' : JSON.stringify(opts.payload);
		const authorization =
			opts.authHdr ?? (await auth.authorizationHeader({ method, pathAndQuery: path, body }, now));
		const request = new Request(`https://hub.example.test${path}`, {
			method,
			headers: { authorization, 'content-type': 'application/json' },
			...(method === 'GET' ? {} : { body })
		});
		return factory.serve({ request, peer, body });
	};
	return { factory, auth, call, advance: (ms: number) => (now += ms) };
}

async function signPolicyReceipt(
	auth: TrackerSyncAuth,
	payload: Omit<ModelPolicyReceipt, 'authorization'>,
	at = NOW
): Promise<ModelPolicyReceipt> {
	const gen = payload.generation !== undefined ? { generation: payload.generation } : {};
	const body = JSON.stringify({
		version: payload.version,
		hash: payload.hash,
		operation: payload.operation,
		node: payload.node,
		...gen,
		status: payload.status
	});
	const authorization = await auth.authorizationHeader(
		{ method: 'POST', pathAndQuery: '/sync/model-status/receipt', body },
		at
	);
	return { ...payload, authorization };
}

test('rejects unknown routes, bad auth, non-ingest publishers, invalid payloads, and stale versions', async () => {
	const { call } = makeFixture();
	const publish = { table: { defaultEmber: true }, set_at: NOW, operation: 'op-1' };
	const req = (payload: unknown, authHdr?: string) => ({ payload, authHdr });
	const bad = [
		['GET', '/sync/model-status/unknown', 'dcnuc3', undefined, 404],
		['GET', '/sync/model-status', 'dcnuc3', req(undefined, 'TrackerHMAC ts=0,sig=00'), 401],
		[
			'POST',
			'/admin/job-owner',
			'dcnuc3',
			req({ job: 'model-status', owner: 'mac', generation: 1 }, 'Bearer wrong'),
			401
		],
		['POST', '/sync/model-status', 'harbor-mbp-2', req(publish), 403],
		['POST', '/sync/model-status', 'dcnuc3', req({ table: { rogue: true }, operation: 'bad' }), 400]
	] as const;
	for (const [m, p, peer, opts, status] of bad)
		expect((await call(m, p, peer, opts)).status).toBe(status);
	const ok = await call('POST', '/sync/model-status', 'dcnuc3', { payload: publish });
	expect(ok.status).toBe(200);
	expect(ok.headers.get('cache-control')).toContain('no-store');
	const stale = { ...publish, operation: 'op-stale', expected_version: 0 };
	expect((await call('POST', '/sync/model-status', 'dcnuc3', { payload: stale })).status).toBe(409);
});

test('routes deterministically with quota fallback and never fabricates quota state', async () => {
	const { factory, call } = makeFixture();
	expect(factory.route({ task_type: 'default' })).toMatchObject({ ok: false, status: 404 });
	expect(factory.route({ task_type: 'not-a-type' })).toMatchObject({ ok: false, status: 400 });
	const publish = {
		table: { defaultEmber: true, coordinator: 'opus:high', mapEmberEscapes: ['auth'] },
		routing: {
			taskRoutes: { default: ['ember:medium', 'sonnet:low'] },
			ladder: [{ id: 'haiku', model: 'haiku', effort: 'low' }]
		},
		set_at: NOW,
		operation: 'op-route-1'
	};
	expect((await call('POST', '/sync/model-status', 'dcnuc3', { payload: publish })).status).toBe(
		200
	);
	expect(factory.route({ task_type: 'coordinator' })).toMatchObject({
		ok: true,
		fallback: false,
		decision: { model: 'opus', effort: 'high', version: 1 }
	});
	expect(factory.route({ task_type: 'default' }, ['ember'])).toMatchObject({
		ok: true,
		fallback: true,
		decision: { model: 'sonnet', effort: 'low', version: 1 }
	});
	expect(factory.route({ task_type: 'default' }, ['ember', 'sonnet'])).toMatchObject({
		ok: true,
		fallback: true,
		decision: { model: 'haiku', effort: 'low', version: 1 }
	});
	expect(factory.route({ task_type: 'default' }, ['ember', 'sonnet', 'haiku'])).toMatchObject({
		ok: false,
		status: 503,
		error: 'no-eligible-model-with-quota'
	});
	expect(factory.pullPolicy()).toMatchObject({ paused: false, task_table: { set_at: NOW } });
});

test('verifies signed policy delivery receipts and rejects tampered or stale receipts', async () => {
	const { factory, auth, call } = makeFixture();
	const published = (await (
		await call('POST', '/sync/model-status', 'dcnuc3', {
			payload: { table: { defaultAstra: true }, set_at: NOW, operation: 'op-rec-1' }
		})
	).json()) as { record: { version: number; hash: string; operation: string } };
	const expected = {
		version: published.record.version,
		hash: published.record.hash,
		operation: 'op-rec-1',
		node: 'harbor-mbp-2',
		generation: 1
	};
	const valid = await signPolicyReceipt(auth, { ...expected, status: 'applied' });
	expect(await factory.verifyPolicyReceipt(valid, expected)).toEqual({
		ok: true,
		state: 'applied',
		status: 200,
		version: expected.version,
		hash: expected.hash,
		verified: true
	});
	expect((await factory.verifyPolicyReceipt(null, expected)).status).toBe(400);
	const badHash = await signPolicyReceipt(auth, {
		...expected,
		hash: 'fnv1a-deadbeef',
		status: 'applied'
	});
	expect((await factory.verifyPolicyReceipt(badHash, expected)).status).toBe(409);
	const staleGen = await signPolicyReceipt(auth, { ...expected, generation: 0, status: 'applied' });
	expect((await factory.verifyPolicyReceipt(staleGen, expected)).error).toBe(
		'stale fence generation'
	);
	expect(
		(await factory.verifyPolicyReceipt({ ...valid, status: 'rejected' }, expected)).status
	).toBe(401);
});

test('allows admin owner switch only with valid token after active lease expires', async () => {
	const { factory, call, advance } = makeFixture();
	await call('POST', '/sync/model-status', 'dcnuc3', {
		payload: { table: { defaultAstra: true }, set_at: NOW, operation: 'op-fence-1' }
	});
	const payload = {
		job: 'model-status',
		owner: 'off',
		generation: factory.fenceState().generation
	};
	const authHdr = `Bearer ${ADMIN}`;
	expect((await call('POST', '/admin/job-owner', 'dcnuc3', { payload, authHdr })).status).toBe(409);
	advance(31_000);
	expect((await call('POST', '/admin/job-owner', 'dcnuc3', { payload, authHdr })).status).toBe(200);
	expect(factory.fenceState().owner).toBe('off');
});

test('published exhaustion and local exhaustion both exclude fallback candidates', async () => {
	const { factory, call } = makeFixture();
	const payload = {
		table: { defaultEmber: true, coordinator: 'opus:high', mapEmberEscapes: ['auth'] },
		routing: {
			taskRoutes: { default: ['ember:medium'] },
			ladder: [{ id: 'haiku', model: 'haiku', effort: 'low' }],
			exhaustedModels: ['ember']
		},
		set_at: NOW,
		operation: 'op-route-skip'
	};
	expect((await call('POST', '/sync/model-status', 'dcnuc3', { payload })).status).toBe(200);
	expect(factory.route({ task_type: 'default' })).toMatchObject({
		ok: true,
		decision: { model: 'haiku' },
		fallback: true
	});
	expect(factory.route({ task_type: 'default' }, ['haiku'])).toMatchObject({
		ok: false,
		status: 503
	});
});
