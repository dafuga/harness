import { expect, test } from 'vitest';
import { PhoneReplicaWriteService } from '../src/lib/projects-sessions/phone-replica/PhoneReplicaWriteService';
import { nodeSecretEnvKey } from '../src/lib/projects-sessions/auth/trackerSyncAuth';
import { startPhoneReplicaFixture } from './support/phoneReplicaFixture';

const phoneSecret = 'synthetic-phone-alpha-secret-key-32b';
const macSecret = 'synthetic-primary-mac-secret-key-32b';
const scope = 'a'.repeat(64);

const id = (n: number) => `${n}`.repeat(8) + '-1111-4111-8111-111111111111';
const note = (n: number, itemId: string, text: string) => ({
	version: 1,
	intentId: id(n),
	itemId,
	action: 'note',
	text
});

test('each phone change is saved once and every refusal is exact', async () => {
	const hub = await startPhoneReplicaFixture({
		mock: true,
		dbId: 'phone-write-db',
		importToken: 'synthetic-phone-replica-admin-token-32b',
		nodeSecrets: {
			[nodeSecretEnvKey('phone-alpha')]: phoneSecret,
			[nodeSecretEnvKey('primary-mac')]: macSecret
		},
		initialNow: 1_765_960_000_000
	});
	try {
		const enable = { job: 'phone-replica', owner: 'worker', generation: 0 };
		expect((await hub.admin('/admin/job-owner', enable)).status).toBe(200);
		const stamp = '001765960000000-000001-primary-mac';
		const op = { op_id: stamp, item_id: 'item001', hlc: stamp, node: 'primary-mac' };
		const fields = { title: 'Sample task', status: 'open', agent: 'harness' };
		const seeded = await hub.send({
			method: 'POST',
			path: '/sync/push',
			node: 'primary-mac',
			secret: macSecret,
			text: JSON.stringify({ node: 'primary-mac', ops: [{ ...op, fields }] })
		});
		expect(seeded.status).toBe(200);
		const phone = { node: 'phone-alpha', secret: phoneSecret };
		const headers = { 'x-tracker-phone-scope': scope };
		const write = async (body: object) => {
			const sent = { method: 'POST' as const, path: '/phone-replica/v1/write', headers, ...phone };
			return (await hub.send({ ...sent, text: JSON.stringify(body) })).json();
		};
		const accepted = (n: number) => ({ intentId: id(n), status: 'accepted' });
		const conflict = (n: number, reason: string) => ({
			intentId: id(n),
			status: 'conflict',
			reason
		});
		expect(await write(note(1, 'item001', 'first'))).toEqual(accepted(1));
		expect(await write(note(1, 'item001', 'first'))).toEqual(accepted(1));
		expect(await write(note(1, 'item001', 'other'))).toEqual(conflict(1, 'intent'));
		expect(await write(note(2, 'missing', 'x'))).toEqual(conflict(2, 'item'));
		const done = {
			version: 1,
			intentId: id(3),
			itemId: 'item001',
			action: 'done',
			text: 'finished',
			expectedStatus: 'blocked',
			revision: 'f'.repeat(64)
		};
		expect(await write(done)).toEqual(conflict(3, 'attention'));
		// A refused change leaves no receipt: the same id may be used again.
		expect(await write(note(3, 'item001', 'second'))).toEqual(accepted(3));
		const pull = await hub.send({
			method: 'GET',
			path: `/phone-replica/v1?scope=${scope}`,
			...phone
		});
		const rows = ((await pull.json()) as { rows: { notes: { text: string }[] }[] }).rows;
		expect(rows[0].notes.map((entry) => entry.text)).toEqual(['second', 'first']);
	} finally {
		await hub.stop();
	}
}, 60_000);

test('a failing store is thrown, so the transaction rolls back', () => {
	const failure = new Error('disk');
	const sql = {
		exec: (query: string) => {
			if (query.includes('SELECT request_hash')) throw failure;
			return { toArray: () => [] };
		}
	} as unknown as SqlStorage;
	const intent = note(1, 'item001', 'x') as never;
	const input = {
		scope: 's',
		hubNode: 'n',
		now: 0,
		intent,
		requestHash: 'h',
		currentRevision: null
	};
	expect(() => new PhoneReplicaWriteService().commit(sql, input)).toThrow(failure);
});
