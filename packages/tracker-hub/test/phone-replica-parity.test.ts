import { expect, test } from 'vitest';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import {
	hub as nativeHub,
	updatedAt
} from '../../../test/services/projects-sessions/trackerPhoneFixture';
import { startPhoneReplicaFixture, type PhoneReplicaFixture } from './support/phoneReplicaFixture';

const adminToken = 'synthetic-parity-admin-token-32bytes';
const phoneSecret = 'synthetic-parity-phone-secret-32byte';
const macSecret = 'synthetic-parity-mac-secret-32bytes0';
const scope = 'a'.repeat(64);
const baseMs = Date.parse(updatedAt);
const nodeSecrets = {
	[nodeSecretEnvKey('phone-parity')]: phoneSecret,
	[nodeSecretEnvKey('fixture')]: macSecret
};

async function pushToCloud(
	cloud: PhoneReplicaFixture,
	op: { itemId: string; fields: Record<string, unknown>; seq: number }
) {
	const stamp = `${String(baseMs).padStart(15, '0')}-${String(op.seq).padStart(6, '0')}-fixture`;
	const res = await cloud.send({
		method: 'POST',
		path: '/sync/push',
		node: 'fixture',
		secret: macSecret,
		text: JSON.stringify({
			node: 'fixture',
			ops: [{ op_id: stamp, item_id: op.itemId, fields: op.fields, hlc: stamp, node: 'fixture' }]
		})
	});
	expect(res.status).toBe(200);
}

async function pullCloud(cloud: PhoneReplicaFixture, cursor?: string) {
	const suffix = cursor ? `&cursor=${cursor}` : '';
	const res = await cloud.send({
		method: 'GET',
		path: `/phone-replica/v1?scope=${scope}${suffix}`,
		node: 'phone-parity',
		secret: phoneSecret
	});
	return res.json() as Promise<{
		kind: string;
		cursor: string;
		rows?: Array<Record<string, unknown>>;
		operations?: Array<{ id: string; row: Record<string, unknown> | null }>;
	}>;
}

async function verifySnapshotParity(
	native: ReturnType<typeof nativeHub>,
	cloud: PhoneReplicaFixture
) {
	const itemFields = {
		title: 'Review task',
		status: 'open',
		agent: 'harness',
		'note+': 'api_key=synthetic-example-secret'
	};
	native.item('fixture001', itemFields);
	native.item('fixture002', { title: 'Private item', status: 'open', sensitive: true });
	await pushToCloud(cloud, { itemId: 'fixture001', fields: itemFields, seq: 1 });
	await pushToCloud(cloud, {
		itemId: 'fixture002',
		fields: { title: 'Private item', status: 'open', sensitive: true },
		seq: 2
	});
	const nativeSnap = (await (await native.pull()).json()) as {
		kind: string;
		cursor: string;
		rows: Array<Record<string, unknown>>;
	};
	const cloudSnap = await pullCloud(cloud);
	expect(cloudSnap.kind).toBe(nativeSnap.kind);
	expect(cloudSnap.rows).toHaveLength(nativeSnap.rows.length);
	expect(cloudSnap.rows?.[0]).toMatchObject({
		id: nativeSnap.rows[0].id,
		title: nativeSnap.rows[0].title,
		project: nativeSnap.rows[0].project,
		status: nativeSnap.rows[0].status,
		stage: nativeSnap.rows[0].stage,
		planning: nativeSnap.rows[0].planning,
		updatedAt: nativeSnap.rows[0].updatedAt,
		dueAt: nativeSnap.rows[0].dueAt,
		flag: nativeSnap.rows[0].flag
	});
	expect(cloudSnap.rows?.[0].notes).toMatchObject([
		{ author: 'fixture', at: updatedAt, text: '[redacted]' }
	]);
	expect(JSON.stringify(cloudSnap)).not.toMatch(/Private item|synthetic-example/);
	return { nativeCursor: nativeSnap.cursor, cloudCursor: cloudSnap.cursor };
}

async function verifyDeltaWriteAndTombstoneParity(
	native: ReturnType<typeof nativeHub>,
	cloud: PhoneReplicaFixture,
	cursors: { nativeCursor: string; cloudCursor: string }
) {
	const planningEdit = {
		planning_artifact_detail: '{"summary":"Designs are ready"}',
		planning_promotion_detail: JSON.stringify({ by: 'Fixture Planner', at: updatedAt })
	};
	native.item('fixture001', planningEdit);
	await pushToCloud(cloud, { itemId: 'fixture001', fields: planningEdit, seq: 3 });
	const nativeDelta = (await (await native.pull('&cursor=' + cursors.nativeCursor)).json()) as {
		cursor: string;
		operations: Array<{ id: string; row: Record<string, unknown> }>;
	};
	const cloudDelta = await pullCloud(cloud, cursors.cloudCursor);
	expect(cloudDelta.operations?.[0].row?.stage).toBe(nativeDelta.operations[0].row.stage);
	expect(cloudDelta.operations?.[0].row?.planning).toEqual(nativeDelta.operations[0].row.planning);
	const intentId = '22222222-2222-4222-8222-222222222222';
	const nativeReceipt = await (
		await native.write({ intentId, action: 'note', text: 'Parity phone note' })
	).json();
	const cloudReceipt = await (
		await cloud.send({
			method: 'POST',
			path: '/phone-replica/v1/write',
			node: 'phone-parity',
			secret: phoneSecret,
			headers: { 'x-tracker-phone-scope': scope },
			text: JSON.stringify({
				version: 1,
				intentId,
				itemId: 'fixture001',
				action: 'note',
				text: 'Parity phone note'
			})
		})
	).json();
	expect(cloudReceipt).toEqual(nativeReceipt);
	native.item('fixture001', { deleted: true });
	await pushToCloud(cloud, { itemId: 'fixture001', fields: { deleted: true }, seq: 4 });
	const nativeRemoved = (await (await native.pull('&cursor=' + nativeDelta.cursor)).json()) as {
		operations: unknown[];
	};
	const cloudRemoved = await pullCloud(cloud, cloudDelta.cursor);
	expect(cloudRemoved.operations).toEqual(nativeRemoved.operations);
}

test('Cloudflare phone replica matches native TrackerPhoneReplicaService visible output without a real phone', async () => {
	const native = nativeHub();
	const cloud = await startPhoneReplicaFixture({
		mock: true,
		dbId: 'parity-hub-db',
		importToken: adminToken,
		nodeSecrets,
		initialNow: baseMs
	});
	try {
		expect(
			(
				await cloud.admin('/admin/job-owner', {
					job: 'phone-replica',
					owner: 'worker',
					generation: 0
				})
			).status
		).toBe(200);
		const cursors = await verifySnapshotParity(native, cloud);
		await verifyDeltaWriteAndTombstoneParity(native, cloud, cursors);
	} finally {
		await cloud.stop();
		native.db.close();
	}
}, 20_000);
