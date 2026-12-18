import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import { startPhoneReplicaFixture, type PhoneReplicaFixture } from './support/phoneReplicaFixture';

const adminToken = 'synthetic-phone-replica-admin-token-32b';
const phoneASecret = 'synthetic-phone-alpha-secret-key-32b';
const phoneBSecret = 'synthetic-phone-beta-secret-key-32by';
const macSecret = 'synthetic-primary-mac-secret-key-32b';
const scopeA = 'a'.repeat(64);
const scopeB = 'b'.repeat(64);
const intentId = '11111111-1111-4111-8111-111111111111';
const nodeSecrets = {
	[nodeSecretEnvKey('phone-alpha')]: phoneASecret,
	[nodeSecretEnvKey('phone-beta')]: phoneBSecret,
	[nodeSecretEnvKey('primary-mac')]: macSecret
};

const pullPhone = (hub: PhoneReplicaFixture, node: string, secret: string, query: string) =>
	hub.send({ method: 'GET', path: `/phone-replica/v1?${query}`, node, secret });

const writePhoneA = (hub: PhoneReplicaFixture, text: string) =>
	hub.send({
		method: 'POST',
		path: '/phone-replica/v1/write',
		node: 'phone-alpha',
		secret: phoneASecret,
		headers: { 'x-tracker-phone-scope': scopeA },
		text: JSON.stringify({ version: 1, intentId, itemId: 'item001', action: 'note', text })
	});

async function pushOp(
	hub: PhoneReplicaFixture,
	op: { itemId: string; fields: Record<string, unknown>; ms: number; seq: number }
) {
	const stamp = `${String(op.ms).padStart(15, '0')}-${String(op.seq).padStart(6, '0')}-primary-mac`;
	const res = await hub.send({
		method: 'POST',
		path: '/sync/push',
		node: 'primary-mac',
		secret: macSecret,
		text: JSON.stringify({
			node: 'primary-mac',
			ops: [
				{ op_id: stamp, item_id: op.itemId, fields: op.fields, hlc: stamp, node: 'primary-mac' }
			]
		})
	});
	expect(res.status).toBe(200);
}

async function seedAndVerifyCatchup(hub: PhoneReplicaFixture, baseMs: number) {
	const enable = await hub.admin('/admin/job-owner', {
		job: 'phone-replica',
		owner: 'worker',
		generation: 0
	});
	expect(enable.status).toBe(200);
	await pushOp(hub, {
		itemId: 'item001',
		fields: { title: 'Initial task', status: 'open', agent: 'harness' },
		ms: baseMs,
		seq: 1
	});
	await pushOp(hub, {
		itemId: 'item002',
		fields: { title: 'Hidden secret', status: 'open', sensitive: true },
		ms: baseMs,
		seq: 2
	});
	const snapA = (await (
		await pullPhone(hub, 'phone-alpha', phoneASecret, `scope=${scopeA}`)
	).json()) as {
		kind: string;
		cursor: string;
		rows: Array<{ id: string }>;
	};
	expect(snapA.kind).toBe('snapshot');
	expect(snapA.rows.map((row) => row.id)).toEqual(['item001']);
	await pushOp(hub, {
		itemId: 'item001',
		fields: { status: 'in_progress' },
		ms: baseMs + 1000,
		seq: 3
	});
	const delta = await (
		await pullPhone(hub, 'phone-alpha', phoneASecret, `scope=${scopeA}&cursor=${snapA.cursor}`)
	).json();
	expect(delta).toMatchObject({
		kind: 'delta',
		operations: [{ id: 'item001', row: { status: 'in_progress' } }]
	});
	expect(await (await writePhoneA(hub, 'Offline phone note')).json()).toEqual({
		intentId,
		status: 'accepted'
	});
	return snapA.cursor;
}

async function verifyReplayAndIsolation(hub: PhoneReplicaFixture, cursorA: string) {
	expect(await (await writePhoneA(hub, 'Offline phone note')).json()).toEqual({
		intentId,
		status: 'accepted'
	});
	expect(await (await writePhoneA(hub, 'Changed')).json()).toEqual({
		intentId,
		status: 'conflict',
		reason: 'intent'
	});
	expect((await pullPhone(hub, 'phone-beta', phoneBSecret, `scope=${scopeA}`)).status).toBe(403);
	const stolen = await pullPhone(
		hub,
		'phone-beta',
		phoneBSecret,
		`scope=${scopeB}&cursor=${cursorA}`
	);
	expect(await stolen.json()).toEqual({ kind: 'reset', reason: 'cursor' });
}

async function verifyRevocation(hub: PhoneReplicaFixture, cursorA: string) {
	expect((await hub.admin('/admin/revoke', { node: 'phone-alpha' })).status).toBe(200);
	expect(
		(await pullPhone(hub, 'phone-alpha', phoneASecret, `scope=${scopeA}&cursor=${cursorA}`)).status
	).toBe(401);
	expect((await writePhoneA(hub, 'Offline phone note')).status).toBe(401);
	const snapB = await pullPhone(hub, 'phone-beta', phoneBSecret, `scope=${scopeB}`);
	expect(snapB.status).toBe(200);
	const snapBJson = (await snapB.json()) as { rows: Array<{ notes: Array<{ text: string }> }> };
	expect(snapBJson.rows[0].notes.map((note) => note.text)).toEqual(['Offline phone note']);
}

test('mock fixture production guard refuses non-mock calls', async () => {
	await expect(startPhoneReplicaFixture({ mock: false as unknown as true })).rejects.toThrow(
		'PhoneReplica MOCK fixture requires Vitest in test mode'
	);
});

test('verifies snapshot, deltas, catch-up, replay, revocation, and isolation across DO restart', async () => {
	const persistPath = mkdtempSync(join(tmpdir(), 'tracker-phone-replica-'));
	const baseMs = 1_765_960_000_000;
	let hub = await startPhoneReplicaFixture({
		mock: true,
		dbId: 'phone-test-db-1',
		importToken: adminToken,
		persistPath,
		nodeSecrets,
		initialNow: baseMs
	});
	try {
		expect(hub.logs.some((line) => line.startsWith('[MOCK] PhoneReplica'))).toBe(true);
		const cursorA = await seedAndVerifyCatchup(hub, baseMs);
		await hub.stop();
		hub = await startPhoneReplicaFixture({
			mock: true,
			importToken: adminToken,
			persistPath,
			nodeSecrets,
			initialNow: baseMs + 2000
		});
		await verifyReplayAndIsolation(hub, cursorA);
		await verifyRevocation(hub, cursorA);
	} finally {
		await hub.stop();
		rmSync(persistPath, { recursive: true, force: true });
	}
}, 20_000);
