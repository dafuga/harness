import { expect, test } from 'vitest';
import type { TrackerSyncAuth } from '../../../tracker-hub/src/lib/projects-sessions/auth/trackerSyncAuth';
import type { ModelPolicyReceipt } from '../../src/lib/factories/ModelsServerFactory';
import { ADMIN, makeFixture, NOW } from './models-server-factory.fixture';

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
