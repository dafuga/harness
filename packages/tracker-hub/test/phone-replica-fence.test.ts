import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import { startPhoneReplicaFixture, type PhoneReplicaFixture } from './support/phoneReplicaFixture';

const adminToken = 'synthetic-phone-fence-admin-token-32b';
const phoneSecret = 'synthetic-phone-alpha-secret-key-32b';
const macSecret = 'synthetic-primary-mac-secret-key-32b';
const scope = 'a'.repeat(64);
const macProcA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const macProcB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const nodeSecrets = {
	[nodeSecretEnvKey('phone-alpha')]: phoneSecret,
	[nodeSecretEnvKey('primary-mac')]: macSecret
};

async function macFence(hub: PhoneReplicaFixture, payload: Record<string, unknown>) {
	const res = await hub.send({
		method: 'POST',
		path: '/sync/job-fence',
		node: 'primary-mac',
		secret: macSecret,
		text: JSON.stringify(payload)
	});
	return res.json() as Promise<{ allowed: boolean; generation: number; expiresAt: number }>;
}

async function pullPhoneStatus(hub: PhoneReplicaFixture): Promise<number> {
	const res = await hub.send({
		method: 'GET',
		path: `/phone-replica/v1?scope=${scope}`,
		node: 'phone-alpha',
		secret: phoneSecret
	});
	return res.status;
}

async function verifyMacRaceAndHandoff(hub: PhoneReplicaFixture) {
	expect(await pullPhoneStatus(hub)).toBe(503);
	expect(
		(await hub.admin('/admin/job-owner', { job: 'phone-replica', owner: 'mac', generation: 0 }))
			.status
	).toBe(200);
	expect(
		(await hub.admin('/admin/job-owner', { job: 'chief', owner: 'mac', generation: 0 })).status
	).toBe(200);
	expect(
		await macFence(hub, {
			job: 'phone-replica',
			action: 'acquire',
			owner: macProcA,
			generation: 1,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: true, generation: 2 });
	expect(
		await macFence(hub, {
			job: 'phone-replica',
			action: 'acquire',
			owner: macProcB,
			generation: 2,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: false, generation: 2 });
	expect(
		(await hub.admin('/admin/job-owner', { job: 'phone-replica', owner: 'worker', generation: 2 }))
			.status
	).toBe(409);
	expect(
		await macFence(hub, {
			job: 'chief',
			action: 'acquire',
			owner: macProcA,
			generation: 1,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: true, generation: 2 });
}

async function verifyWorkerActivationAndReverseHandoff(hub: PhoneReplicaFixture) {
	expect(
		await macFence(hub, { job: 'phone-replica', action: 'release', owner: macProcA, generation: 2 })
	).toMatchObject({ allowed: true });
	expect(
		(await hub.admin('/admin/job-owner', { job: 'phone-replica', owner: 'worker', generation: 2 }))
			.status
	).toBe(200);
	expect(
		await macFence(hub, {
			job: 'phone-replica',
			action: 'renew',
			owner: macProcA,
			generation: 2,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: false, generation: 3 });
	expect(await pullPhoneStatus(hub)).toBe(200);
	expect(
		await macFence(hub, {
			job: 'chief',
			action: 'renew',
			owner: macProcA,
			generation: 2,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: true, generation: 2 });
	expect(
		(await hub.admin('/admin/job-owner', { job: 'phone-replica', owner: 'mac', generation: 3 }))
			.status
	).toBe(200);
	expect(await pullPhoneStatus(hub)).toBe(503);
	expect(
		await macFence(hub, {
			job: 'phone-replica',
			action: 'acquire',
			owner: macProcA,
			generation: 4,
			db_id: 'fence-db-1',
			cursor: 0
		})
	).toMatchObject({ allowed: true, generation: 5 });
}

test('fences Mac vs Worker ownership, keeps unrelated Mac jobs active, and proves reverse handoff', async () => {
	const hub = await startPhoneReplicaFixture({
		mock: true,
		dbId: 'fence-db-1',
		importToken: adminToken,
		nodeSecrets,
		jobsNode: 'primary-mac',
		initialNow: 1_765_970_000_000
	});
	try {
		await verifyMacRaceAndHandoff(hub);
		await verifyWorkerActivationAndReverseHandoff(hub);
	} finally {
		await hub.stop();
	}
}, 20_000);
