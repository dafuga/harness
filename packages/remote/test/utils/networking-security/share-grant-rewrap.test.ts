import { beforeEach, expect, test, vi } from 'vitest';
import type * as ShareChainEntryModule from '../../../src/utils/networking-security/shareChainEntry';
import type {
	RawScopeKeys,
	SealedChainState,
	SealedDeviceKeys
} from '../../../src/models/networking-security/Sealed.types';
import type {
	ShareChainState,
	ShareMemberStatus
} from '../../../src/models/networking-security/Share.types';
import { toBase64Url } from '../../../src/utils/networking-security/remoteBytes';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../../src/utils/networking-security/sealedDevice';
import { newScopeKeys } from '../../../src/utils/networking-security/sealedScopeKeys';
import { shareCommitment } from '../../../src/utils/networking-security/shareChainEntry';
import {
	openShareGrant,
	rewrapShareGrant,
	shareGrant
} from '../../../src/utils/networking-security/shareGrant';

vi.mock('../../../src/utils/networking-security/shareChainEntry', async (original) => {
	const real = await original<typeof ShareChainEntryModule>();
	return { ...real, shareCommitment: vi.fn(real.shareCommitment) };
});

const BOB = 'acct-bob';

function sealedFor(account: string, devices: SealedDeviceKeys[]): SealedChainState {
	const entries = devices.map((keys) => [
		keys.deviceId,
		{ ...sealedDevicePublic(keys, 'admin', []), active: true }
	]);
	return { account, seq: 0, head: 'head', devices: Object.fromEntries(entries), scopes: {} };
}

function member(status: ShareMemberStatus): ShareChainState['members'] {
	const row = { account: BOB, email: null, role: 'editor' as const, status };
	return { [BOB]: { ...row, joinedAtEpoch: 1, revokedAtEpoch: null, lastRemovedSeq: null } };
}

async function setup() {
	const [phone, mac] = [await sealedDevice(), await sealedDevice()];
	const raw: RawScopeKeys = { ...newScopeKeys(), epoch: 1 };
	const chain: ShareChainState = {
		resource: toBase64Url(raw.scopeId),
		kind: 'list',
		ownerAccount: 'acct-owner',
		seq: 2,
		head: 'head-2',
		epoch: 1,
		commitments: { 1: toBase64Url(await shareCommitment(raw)) },
		roleByEpoch: { 1: { [BOB]: 'editor' } },
		members: member('accepted'),
		invites: {},
		stale: false
	};
	const grant = await shareGrant(raw, BOB, sealedDevicePublic(phone, 'admin', []));
	const target = { sealed: sealedFor(BOB, [phone, mac]), deviceId: mac.deviceId };
	vi.mocked(shareCommitment).mockClear();
	return { phone, mac, raw, chain, grant, target };
}

/** The very buffers the helper unwrapped, as seen by its commitment check. */
function expectUnwrappedZeroed(): void {
	const seen = vi.mocked(shareCommitment).mock.calls.map(([raw]) => raw);
	expect(seen.length).toBeGreaterThan(0);
	for (const raw of seen) {
		expect([...raw.dataKey, ...raw.indexKey].every((byte) => byte === 0)).toBe(true);
	}
}

beforeEach(() => {
	// Braces matter: a returned mock would run again as the test's teardown.
	vi.mocked(shareCommitment).mockClear();
});

test('rewrapShareGrant enrolls the same account device and zeroes the unwrapped keys', async () => {
	const { phone, mac, raw, chain, grant, target } = await setup();
	const next = await rewrapShareGrant(grant, phone, chain, target);
	expectUnwrappedZeroed();
	expect(next).toMatchObject({
		resource: grant.resource,
		epoch: 1,
		recipientAccount: BOB,
		recipientDevice: mac.deviceId
	});
	expect(Object.keys(next).sort()).toEqual(Object.keys(grant).sort());
	const opened = await openShareGrant(next, mac, BOB, chain);
	expect(opened.dataKey.extractable).toBe(false);
	expect(toBase64Url(opened.commitment)).toBe(chain.commitments[1]);
	expectUnwrappedZeroed();
	expect(raw.dataKey.some((byte) => byte !== 0)).toBe(true);
});

test('rewrapShareGrant never reaches another account, a non-member or an older epoch', async () => {
	const { phone, chain, grant, target } = await setup();
	const carol = await sealedDevice();
	const foreign = { sealed: sealedFor('acct-carol', [phone, carol]), deviceId: carol.deviceId };
	const refused = async (state: ShareChainState, to: typeof target, code: string) =>
		expect(rewrapShareGrant(grant, phone, state, to)).rejects.toMatchObject({ code });
	await refused(chain, foreign, 'FORBIDDEN');
	for (const status of ['pending', 'revoked', 'left'] as const) {
		await refused({ ...chain, members: member(status) }, target, 'FORBIDDEN');
	}
	await refused({ ...chain, members: {} }, target, 'FORBIDDEN');
	await refused({ ...chain, epoch: 2 }, target, 'EPOCH_MISMATCH');
	await refused({ ...chain, roleByEpoch: { 1: {} } }, target, 'FORBIDDEN');
	await refused({ ...chain, resource: toBase64Url(new Uint8Array(16)) }, target, 'GRANT_INVALID');
	expect(shareCommitment).not.toHaveBeenCalled();
});

test('rewrapShareGrant requires two active admin devices on the verified sealed_chain', async () => {
	const { phone, mac, chain, grant, target } = await setup();
	for (const id of [phone.deviceId, mac.deviceId]) {
		for (const patch of [{ active: false }, { role: 'bot' }, { role: 'recovery' }] as const) {
			const sealed = structuredClone(target.sealed);
			Object.assign(sealed.devices[id], patch);
			await expect(
				rewrapShareGrant(grant, phone, chain, { ...target, sealed })
			).rejects.toMatchObject({ code: 'FORBIDDEN' });
		}
	}
	for (const deviceId of ['unknown-device', 'constructor']) {
		await expect(
			rewrapShareGrant(grant, phone, chain, { ...target, deviceId })
		).rejects.toMatchObject({ code: 'FORBIDDEN' });
	}
	expect(shareCommitment).not.toHaveBeenCalled();
});

test('rewrapShareGrant zeroes the unwrapped keys when the commitment or the wrap fails', async () => {
	const { phone, mac, chain, grant, target } = await setup();
	const forged = { ...chain, commitments: { 1: toBase64Url(new Uint8Array(32)) } };
	await expect(rewrapShareGrant(grant, phone, forged, target)).rejects.toMatchObject({
		code: 'COMMITMENT_MISMATCH'
	});
	expectUnwrappedZeroed();
	vi.mocked(shareCommitment).mockClear();
	const sealed = structuredClone(target.sealed);
	sealed.devices[mac.deviceId].kemPublic = toBase64Url(new Uint8Array(65));
	await expect(rewrapShareGrant(grant, phone, chain, { ...target, sealed })).rejects.toThrow();
	expectUnwrappedZeroed();
});

test('rewrapShareGrant ignores a target device the caller mutates mid-call', async () => {
	const { phone, mac, chain, grant, target } = await setup();
	const other = sealedDevicePublic(await sealedDevice(), 'admin', []);
	const pending = rewrapShareGrant(grant, phone, chain, target);
	Object.assign(target.sealed.devices[mac.deviceId], {
		deviceId: other.deviceId,
		kemPublic: other.kemPublic,
		role: 'bot'
	});
	const next = await pending;
	expect(next.recipientDevice).toBe(mac.deviceId);
	await expect(openShareGrant(next, mac, BOB, chain)).resolves.toBeDefined();
});
