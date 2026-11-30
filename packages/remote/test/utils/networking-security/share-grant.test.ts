import { Aes256Gcm, CipherSuite, DhkemP256HkdfSha256, HkdfSha256 } from '@hpke/core';
import { expect, test } from 'vitest';
import type {
	RawScopeKeys,
	SealedDeviceKeys
} from '../../../src/models/networking-security/Sealed.types';
import type {
	ShareChainState,
	ShareGrant
} from '../../../src/models/networking-security/Share.types';
import { ShareError } from '../../../src/models/networking-security/ShareError';
import {
	bytesText,
	fromBase64Url,
	toBase64Url,
	toHex
} from '../../../src/utils/networking-security/remoteBytes';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../../src/utils/networking-security/sealedDevice';
import {
	openSealedRecord,
	sealedRecord
} from '../../../src/utils/networking-security/sealedRecord';
import {
	newScopeKeys,
	scopeCommitment,
	sealedScopeKeys
} from '../../../src/utils/networking-security/sealedScopeKeys';
import { shareCommitment } from '../../../src/utils/networking-security/shareChainEntry';
import {
	openShareGrant,
	shareGrant,
	shareGrantInfo
} from '../../../src/utils/networking-security/shareGrant';

const BOB = 'acct-bob';
const adminPub = (dev: SealedDeviceKeys) => sealedDevicePublic(dev, 'admin', []);

async function makeChain(
	raw: RawScopeKeys,
	roleByEpoch: ShareChainState['roleByEpoch']
): Promise<ShareChainState> {
	return {
		resource: toBase64Url(raw.scopeId),
		kind: 'list',
		ownerAccount: 'acct-owner',
		seq: 0,
		head: '0'.repeat(64),
		epoch: raw.epoch,
		commitments: { [raw.epoch]: toBase64Url(await shareCommitment(raw)) },
		roleByEpoch,
		members: {},
		invites: {},
		stale: false
	};
}

async function setupGrant() {
	const bob = await sealedDevice();
	const raw = newScopeKeys();
	const chain = await makeChain(raw, { 0: { 'acct-owner': 'owner', [BOB]: 'editor' } });
	return {
		bob,
		raw,
		chain,
		grant: await shareGrant(raw, BOB, adminPub(bob))
	};
}

async function expectCode(promise: Promise<unknown>, code: ShareError['code']): Promise<void> {
	const err = await promise.catch((e: unknown) => e);
	expect(err).toBeInstanceOf(ShareError);
	expect((err as ShareError).code).toBe(code);
}

function flip(b64: string): string {
	const bytes = fromBase64Url(b64);
	bytes[3] ^= 1;
	return toBase64Url(bytes);
}

async function sealShort(grant: ShareGrant, kemPublic: Uint8Array): Promise<ShareGrant> {
	const suite = new CipherSuite({
		kem: new DhkemP256HkdfSha256(),
		kdf: new HkdfSha256(),
		aead: new Aes256Gcm()
	});
	const recipientPublicKey = await suite.kem.deserializePublicKey(kemPublic.slice().buffer);
	const out = await suite.seal(
		{ recipientPublicKey, info: shareGrantInfo(grant).slice().buffer },
		new Uint8Array(32).buffer
	);
	return {
		...grant,
		enc: toBase64Url(new Uint8Array(out.enc)),
		ct: toBase64Url(new Uint8Array(out.ct))
	};
}

test('shareGrantInfo binds domain prefix and canonical metadata', () => {
	const meta = {
		resource: 'res-1',
		epoch: 2,
		recipientAccount: BOB,
		recipientDevice: 'dev-1'
	};
	const info = bytesText(shareGrantInfo(meta));
	expect(info).toBe(
		'harness/share/v1/grant\0{"epoch":2,"recipientAccount":"acct-bob","recipientDevice":"dev-1","resource":"res-1"}'
	);
	expect(bytesText(shareGrantInfo({ ...meta, epoch: 3 }))).not.toBe(info);
});

test('shareGrant and openShareGrant roundtrip into non-extractable working ScopeKeys', async () => {
	const { bob, raw, chain, grant } = await setupGrant();
	expect(fromBase64Url(grant.enc)).toHaveLength(65);
	const wire = JSON.stringify(grant);
	expect(wire).not.toContain(toBase64Url(raw.dataKey));
	expect(wire).not.toContain(toHex(raw.dataKey));
	const keys = await openShareGrant(grant, bob, BOB, chain);
	expect(keys.dataKey.extractable).toBe(false);
	expect(keys.indexKey.extractable).toBe(false);
	expect(keys.commitment).toEqual(await shareCommitment(raw));
	const record = await sealedRecord(
		await sealedScopeKeys(raw),
		{ objectId: new Uint8Array(32), revision: 1n },
		{ ok: 1 }
	);
	expect((await openSealedRecord(keys, record)).value).toEqual({ ok: 1 });
});

test('shareGrant supports uint32 boundary epoch and produces fresh ephemeral wraps', async () => {
	const bob = await sealedDevice();
	const raw = { ...newScopeKeys(), epoch: 0xffffffff };
	const chain = await makeChain(raw, { [0xffffffff]: { [BOB]: 'viewer' } });
	const pub = adminPub(bob);
	const [g1, g2] = await Promise.all([shareGrant(raw, BOB, pub), shareGrant(raw, BOB, pub)]);
	expect(g1.enc).not.toBe(g2.enc);
	expect((await openShareGrant(g1, bob, BOB, chain)).epoch).toBe(0xffffffff);
});

test('shareGrant refuses non-admin devices and invalid raw key inputs', async () => {
	const dev = await sealedDevice();
	const raw = newScopeKeys();
	for (const role of ['bot', 'recovery'] as const) {
		await expectCode(shareGrant(raw, BOB, sealedDevicePublic(dev, role, [])), 'FORBIDDEN');
	}
	const admin = adminPub(dev);
	for (const patch of [
		{ scopeId: new Uint8Array(15) },
		{ dataKey: new Uint8Array(31) },
		{ indexKey: new Uint8Array(33) },
		{ epoch: -1 },
		{ epoch: 1.5 },
		{ epoch: 0x100000000 }
	]) {
		await expectCode(shareGrant({ ...raw, ...patch }, BOB, admin), 'INVALID_INPUT');
	}
});

test('openShareGrant rejects wrong resource, account, device, or missing commitment', async () => {
	const { bob, chain, grant } = await setupGrant();
	const other = await sealedDevice();
	const badRes = toBase64Url(new Uint8Array(15));
	const badOpen = (g: ShareGrant, d = bob, a = BOB, c = chain) =>
		expectCode(openShareGrant(g, d, a, c), 'GRANT_INVALID');
	await badOpen(grant, bob, 'acct-carol');
	await badOpen(grant, other);
	await badOpen(grant, bob, BOB, { ...chain, resource: toBase64Url(new Uint8Array(16)) });
	await badOpen({ ...grant, resource: badRes }, bob, BOB, { ...chain, resource: badRes });
	await badOpen(grant, bob, BOB, { ...chain, commitments: {} });
});

test('openShareGrant rejects revoked and pending members with FORBIDDEN', async () => {
	const bob = await sealedDevice();
	const raw0 = newScopeKeys();
	const raw1 = newScopeKeys(raw0);
	const chain = await makeChain(raw1, {
		0: { 'acct-owner': 'owner', [BOB]: 'editor' },
		1: { 'acct-owner': 'owner' }
	});
	chain.commitments[0] = toBase64Url(await shareCommitment(raw0));
	const pub = adminPub(bob);
	for (const acct of [BOB, 'acct-pending']) {
		await expectCode(
			openShareGrant(await shareGrant(raw1, acct, pub), bob, acct, chain),
			'FORBIDDEN'
		);
	}
	expect((await openShareGrant(await shareGrant(raw0, BOB, pub), bob, BOB, chain)).epoch).toBe(0);
});

test('openShareGrant rejects tampered enc, ct, relabeled info, or wrong payload size', async () => {
	const { bob, chain, grant } = await setupGrant();
	const other = await sealedDevice();
	const fail = (g: ShareGrant, d = bob) =>
		expectCode(openShareGrant(g, d, BOB, chain), 'GRANT_INVALID');
	await fail({ ...grant, enc: flip(grant.enc) });
	await fail({ ...grant, ct: flip(grant.ct) });
	await fail({ ...grant, recipientDevice: other.deviceId }, other);
	await fail(await sealShort(grant, bob.kemPublic));
});

test('openShareGrant rejects forged keys and ScopeKeys commitment with COMMITMENT_MISMATCH', async () => {
	const { bob, raw, chain, grant } = await setupGrant();
	const forged = await shareGrant(
		{ ...newScopeKeys(), scopeId: raw.scopeId, epoch: 0 },
		BOB,
		adminPub(bob)
	);
	await expectCode(openShareGrant(forged, bob, BOB, chain), 'COMMITMENT_MISMATCH');
	chain.commitments[0] = toBase64Url(await scopeCommitment(raw));
	await expectCode(openShareGrant(grant, bob, BOB, chain), 'COMMITMENT_MISMATCH');
});
