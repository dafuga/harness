import { expect, test } from 'vitest';
import type {
	RawScopeKeys,
	SealedChainBody,
	SealedChainEntry,
	SealedDeviceKeys,
	SealedGrant
} from '../../../remote/src/models/networking-security/Sealed.types';
import { expectNoPlaintext } from '../../../remote/test/support/plaintextCanary';
import {
	fromBase64Url,
	toBase64Url,
	toHex
} from '../../../remote/src/utils/networking-security/remoteBytes';
import { sealedChain } from '../../../remote/src/utils/networking-security/sealedChain';
import {
	chainEntryHash,
	sealedChainEntry
} from '../../../remote/src/utils/networking-security/sealedChainEntry';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../../remote/src/utils/networking-security/sealedDevice';
import {
	openSealedGrant,
	sealedGrant
} from '../../../remote/src/utils/networking-security/sealedGrant';
import {
	openSealedRecord,
	sealedRecord
} from '../../../remote/src/utils/networking-security/sealedRecord';
import {
	newScopeKeys,
	scopeCommitment,
	sealedScopeKeys
} from '../../../remote/src/utils/networking-security/sealedScopeKeys';
import { storedRows } from '../support/syncCapture';
import { startSync } from '../support/syncFixture';
import type { SyncFixture } from '../support/syncFixture.types';

import type { RotationFixture } from './sync-v1-devices.test.types';

const session = 'session-enroll';
const account = 'google:fixture-enroll';
const priorRecord = { title: 'Sealed before device approval' };

const answer = async (response: Response) => {
	const body = (await response.json()) as { error?: string };
	return `${response.status} ${body.error ?? 'ok'}`;
};

test('device changes commit their signed entries and exact grants together', async () => {
	const f = await startSync();
	try {
		await checkDeviceChanges(f);
	} finally {
		await f.stop();
	}
}, 60_000);

async function checkDeviceChanges(f: SyncFixture) {
	const admin = await sealedDevice(),
		phone = await sealedDevice();
	const headers = { 'X-Harness-Device': admin.deviceId };
	const keys = newScopeKeys(),
		scope = toBase64Url(keys.scopeId);
	const recipient = sealedDevicePublic(phone, 'admin', [scope]);
	const root = await sign(admin, null, {
		type: 'genesis',
		account,
		devices: [sealedDevicePublic(admin, 'admin', [scope])],
		scopes: [{ scope, epoch: 0, commitment: toBase64Url(await scopeCommitment(keys)) }]
	});
	const post = (path: string, body: unknown) => f.call(session, 'POST', path, { body, headers });
	const read = async () =>
		(await (await f.call(session, 'GET', 'chain', { headers })).json()) as {
			entries: SealedChainEntry[];
		};
	expect(await answer(await post('chain', root))).toBe('201 ok');
	await writePriorRecord(f, keys, headers);
	const enroll = await sign(admin, root, { type: 'enroll', device: recipient });
	const grant = await sealedGrant(account, keys, recipient);
	expect(await deviceGrants(f, phone)).toEqual([]);
	expect(await answer(await post('devices', { entries: [enroll], grants: [] }))).toBe(
		'400 invalid-change'
	);
	expect((await read()).entries).toEqual([root]);
	const batch = { entries: [enroll], grants: [grant] };
	expect(await answer(await post('grants', grant))).toBe('201 ok');
	expect(await answer(await post('devices', batch))).toBe('409 chain-conflict');
	expect((await read()).entries).toEqual([root]);
	await f.db.prepare('DELETE FROM sealed_grants WHERE account = ?').bind(account).run();
	expect(await answer(await post('devices', batch))).toBe('201 ok');
	expect(await answer(await post('devices', batch))).toBe('200 ok');
	const fixture = { admin, phone, keys, root, enroll };
	await checkApprovedGrant(f, fixture, grant, (await read()).entries);
	await checkRotation(f, headers, fixture);
}

async function writePriorRecord(
	f: SyncFixture,
	keys: RawScopeKeys,
	headers: Record<string, string>
) {
	const record = await sealedRecord(
		await sealedScopeKeys(keys),
		{ objectId: crypto.getRandomValues(new Uint8Array(32)), revision: 0n },
		priorRecord
	);
	const scope = toBase64Url(keys.scopeId);
	const response = await f.call(session, 'POST', `ops/${scope}`, {
		headers,
		body: [toBase64Url(record)]
	});
	expect(response.status).toBe(201);
}

async function deviceGrants(f: SyncFixture, device: SealedDeviceKeys): Promise<SealedGrant[]> {
	const headers = { 'X-Harness-Device': device.deviceId };
	const response = await f.call(session, 'GET', `grants?device=${device.deviceId}`, { headers });
	expect(response.status).toBe(200);
	return ((await response.json()) as { grants: SealedGrant[] }).grants;
}

async function checkApprovedGrant(
	f: SyncFixture,
	fixture: RotationFixture,
	grant: SealedGrant,
	entries: SealedChainEntry[]
) {
	const { phone, keys } = fixture;
	const grants = await deviceGrants(f, phone);
	expect(grants).toEqual([grant]);
	const scopeKey = await openSealedGrant(grants[0], phone, await sealedChain(entries, { account }));
	const headers = { 'X-Harness-Device': phone.deviceId };
	const response = await f.call(session, 'GET', `ops/${grant.scope}`, { headers });
	expect(response.status).toBe(200);
	const { ops } = (await response.json()) as { ops: { envelope: string }[] };
	expect(ops).toHaveLength(1);
	const opened = await openSealedRecord(scopeKey, fromBase64Url(ops[0].envelope));
	expect(opened.value).toEqual(priorRecord);
	expectNoPlaintext(
		[...f.sent, ...(await storedRows(f))],
		[priorRecord.title, toBase64Url(keys.dataKey), toHex(keys.dataKey)]
	);
}

async function checkRotation(
	f: SyncFixture,
	headers: Record<string, string>,
	input: RotationFixture
) {
	const { admin, phone, keys, root, enroll } = input;
	const headersAndBody = (body: unknown) => ({ headers, body });
	const post = (_path: string, body: unknown) =>
		f.call(session, 'POST', 'devices', headersAndBody(body));
	const read = async () =>
		(await (await f.call(session, 'GET', 'chain', { headers })).json()) as {
			entries: SealedChainEntry[];
		};
	const scope = toBase64Url(keys.scopeId);
	const recipient = sealedDevicePublic(phone, 'admin', [scope]);
	const revoke = await sign(admin, enroll, { type: 'revoke', device: phone.deviceId });
	const fresh = newScopeKeys(keys);
	const rotate = await sign(admin, revoke, {
		type: 'rotate',
		commitment: {
			scope,
			epoch: 1,
			commitment: toBase64Url(await scopeCommitment(fresh))
		}
	});
	const newGrant = await sealedGrant(account, fresh, sealedDevicePublic(admin, 'admin', [scope]));
	expect(
		await answer(
			await post('devices', {
				entries: [revoke, rotate],
				grants: [newGrant, await sealedGrant(account, fresh, recipient)]
			})
		)
	).toBe('400 invalid-change');
	expect((await read()).entries).toEqual([root, enroll]);
	expect(
		await answer(await post('devices', { entries: [revoke, rotate], grants: [newGrant] }))
	).toBe('201 ok');
	expect((await read()).entries).toEqual([root, enroll, revoke, rotate]);
	expect((await deviceGrants(f, phone)).map(({ epoch }) => epoch)).toEqual([0]);
	expect(await deviceGrants(f, admin)).toEqual([newGrant]);
}

async function sign(admin: SealedDeviceKeys, last: SealedChainEntry | null, body: SealedChainBody) {
	const seq = last ? last.seq + 1 : 0;
	return sealedChainEntry(admin, {
		seq,
		at: seq + 1,
		prev: last ? await chainEntryHash(last) : '',
		by: admin.deviceId,
		body
	});
}
