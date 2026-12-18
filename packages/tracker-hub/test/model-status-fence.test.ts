import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	modelStatusFixture,
	syntheticModelStatusMarkdowns,
	type SignedHubCall
} from './support/modelStatusFixture';

const adminToken = 'synthetic-model-status-admin-token-32b';
const secrets = {
	'daniel-primary-mbp': 'synthetic-secret-primary-mac-32bytes-ok',
	dcnuc3: 'synthetic-secret-dcnuc3-node-32bytes-ok'
} as const;
const nodeSecretsEnv = Object.fromEntries(
	Object.entries(secrets).map(([node, secret]) => [nodeSecretEnvKey(node), secret])
);
const macFenceCall = (body: Record<string, unknown>): SignedHubCall => ({
	method: 'POST',
	path: '/sync/job-fence',
	node: 'daniel-primary-mbp',
	secret: secrets['daniel-primary-mbp'],
	body
});
const ownerSwitchCall = (owner: 'mac' | 'worker' | 'off', generation: number): SignedHubCall => ({
	method: 'POST',
	path: '/admin/job-owner',
	bearer: adminToken,
	body: { job: 'model-status', owner, generation }
});
const publishCall = (node: keyof typeof secrets, body: Record<string, unknown>): SignedHubCall => ({
	method: 'POST',
	path: '/sync/model-status',
	node,
	secret: secrets[node],
	body
});

async function runMacPhase(call: (req: SignedHubCall) => Promise<Response>) {
	const acqMs = await call(
		macFenceCall({
			job: 'model-status',
			action: 'acquire',
			generation: 0,
			holder: 'mac-proc-1',
			operation: 'acq-ms-1',
			db_id: 'cf-hub-b7-db-fence',
			cursor: 0
		})
	);
	expect(await acqMs.json()).toMatchObject({ allowed: true, generation: 1 });
	const acqStarts = await call(
		macFenceCall({
			job: 'starts',
			action: 'acquire',
			generation: 0,
			holder: 'mac-proc-1',
			operation: 'acq-starts-1'
		})
	);
	expect(await acqStarts.json()).toMatchObject({ allowed: true, generation: 1 });
	const macPub = await call(
		publishCall('daniel-primary-mbp', {
			markdown: syntheticModelStatusMarkdowns.astraDefault,
			set_at: 1_766_000_101_000,
			operation: 'op-fence-v1',
			generation: 1,
			holder: 'mac-proc-1',
			actor_owner: 'mac'
		})
	);
	expect(macPub.status).toBe(200);
	const racingWorker = await call(
		publishCall('dcnuc3', {
			markdown: syntheticModelStatusMarkdowns.neonWithRules,
			set_at: 1_766_000_102_000,
			operation: 'op-race-worker',
			actor_owner: 'worker'
		})
	);
	expect(racingWorker.status).toBe(409);
	expect((await call(ownerSwitchCall('worker', 1))).status).toBe(409);
}

async function handoffMacToWorker(call: (req: SignedHubCall) => Promise<Response>) {
	await call(
		macFenceCall({
			job: 'model-status',
			action: 'release',
			generation: 1,
			holder: 'mac-proc-1',
			operation: 'rel-ms-1'
		})
	);
	const switched = await call(ownerSwitchCall('worker', 1));
	expect(switched.status).toBe(200);
	expect(await switched.json()).toMatchObject({ owner: 'worker', generation: 2 });
	const staleMac = await call(
		publishCall('daniel-primary-mbp', {
			markdown: syntheticModelStatusMarkdowns.antigravityDefault,
			set_at: 1_766_000_103_000,
			operation: 'op-stale-mac',
			generation: 1,
			holder: 'mac-proc-1',
			actor_owner: 'mac'
		})
	);
	expect(staleMac.status).toBe(409);
	const startsRenew = await call(
		macFenceCall({
			job: 'starts',
			action: 'renew',
			generation: 1,
			holder: 'mac-proc-1',
			operation: 'renew-starts-1'
		})
	);
	expect(await startsRenew.json()).toMatchObject({ allowed: true });
}

async function runReverseHandoffToMac(
	call: (req: SignedHubCall) => Promise<Response>,
	advance: (ms: number) => Promise<void>
) {
	// Reverse handoff blocked while Worker lease is active; succeeds after expiry without overlap.
	expect((await call(ownerSwitchCall('mac', 3))).status).toBe(409);
	await advance(35_000);
	const reverse = await call(ownerSwitchCall('mac', 3));
	expect(reverse.status).toBe(200);
	expect(await reverse.json()).toMatchObject({ owner: 'mac', generation: 4 });
	expect(
		(
			await call(
				publishCall('dcnuc3', {
					markdown: syntheticModelStatusMarkdowns.antigravityDefault,
					set_at: 1_766_000_150_000,
					operation: 'op-stale-worker',
					actor_owner: 'worker'
				})
			)
		).status
	).toBe(409);
	const reacquire = await call(
		macFenceCall({
			job: 'model-status',
			action: 'acquire',
			generation: 4,
			holder: 'mac-proc-2',
			operation: 'acq-ms-2'
		})
	);
	expect(await reacquire.json()).toMatchObject({ allowed: true, generation: 5 });
	const macPubV3 = await call(
		publishCall('daniel-primary-mbp', {
			markdown: syntheticModelStatusMarkdowns.antigravityDefault,
			set_at: 1_766_000_160_000,
			operation: 'op-mac-v3',
			generation: 5,
			holder: 'mac-proc-2',
			actor_owner: 'mac'
		})
	);
	expect(macPubV3.status).toBe(200);
	expect(await macPubV3.json()).toMatchObject({ record: { version: 3 } });
}

test('races Mac and Worker ownership, proves fenced handoff & reverse handoff, keeps unrelated Mac jobs running, and survives DO restart + replay', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'tracker-hub-b7-'));
	const fixture = modelStatusFixture({ mock: true });
	const workerConfig = {
		dbId: 'cf-hub-b7-db-fence',
		importToken: adminToken,
		nodeSecrets: nodeSecretsEnv,
		macNode: 'daniel-primary-mbp',
		defaultOwner: 'mac' as const,
		persistPath,
		initialNow: 1_766_000_100_000
	};
	let hub = await fixture.startWorker(workerConfig);
	try {
		await runMacPhase(hub.call);
		await handoffMacToWorker(hub.call);
		const workerPub = await hub.call(
			publishCall('dcnuc3', {
				markdown: syntheticModelStatusMarkdowns.neonWithRules,
				set_at: 1_766_000_105_000,
				operation: 'op-worker-v2',
				actor_owner: 'worker'
			})
		);
		expect(workerPub.status).toBe(200);
		expect(await workerPub.json()).toMatchObject({ record: { version: 2 } });

		// Restart Durable Object over same SQLite directory and verify persistence + idempotent replay.
		await hub.stop();
		hub = await fixture.startWorker({ ...workerConfig, initialNow: 1_766_000_106_000 });
		const replay = await hub.call(
			publishCall('dcnuc3', {
				markdown: syntheticModelStatusMarkdowns.neonWithRules,
				set_at: 1_766_000_105_000,
				operation: 'op-worker-v2',
				actor_owner: 'worker'
			})
		);
		expect(replay.status).toBe(200);
		expect(await replay.json()).toMatchObject({ replayed: true, record: { version: 2 } });

		await runReverseHandoffToMac(hub.call, hub.advance);
		expect(fixture.externalCalls).toEqual([]);
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
});
