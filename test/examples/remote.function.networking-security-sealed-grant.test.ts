import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { SealedError } from '../../packages/remote/src/models/networking-security/SealedError';
import { toBase64Url } from '../../packages/remote/src/utils/networking-security/remoteBytes';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../packages/remote/src/utils/networking-security/sealedDevice';
import {
	openSealedGrant,
	sealedGrant,
	sealedGrantInfo
} from '../../packages/remote/src/utils/networking-security/sealedGrant';
import { scopeCommitment } from '../../packages/remote/src/utils/networking-security/sealedScopeKeys';

async function grantFixture() {
	const device = await sealedDevice();
	const raw = {
		scopeId: new Uint8Array(16).fill(7),
		epoch: 0,
		dataKey: new Uint8Array(32).fill(1),
		indexKey: new Uint8Array(32).fill(2)
	};
	const scope = toBase64Url(raw.scopeId);
	const commitment = toBase64Url(await scopeCommitment(raw));
	const publicDevice = sealedDevicePublic(device, 'bot', [scope]);
	const grant = await sealedGrant('acct', raw, publicDevice);
	const chain = {
		account: 'acct',
		seq: 0,
		head: '',
		devices: { [device.deviceId]: { ...publicDevice, active: true } },
		scopes: { [scope]: { epoch: 0, commitments: { 0: commitment }, stale: false } }
	};
	return { device, raw, scope, commitment, publicDevice, grant, chain };
}

test('Wraps and opens scope keys for the granted device', async () => {
	const { device, scope, commitment, grant, chain } = await grantFixture();
	const keys = await openSealedGrant(grant, device, chain);
	expect(grant).toMatchObject({ account: 'acct', scope, epoch: 0, device: device.deviceId });
	expect(grant.enc).toEqual(expect.any(String));
	expect(grant.ct).toEqual(expect.any(String));
	expect(toBase64Url(keys.commitment)).toBe(commitment);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-grant',
			symbol: 'sealedGrant',
			state: 'wraps-and-opens-scope-keys-for-the-granted-device',
			evidence: 'examples-cases',
			file: 'wraps-and-opens-scope-keys-for-the-granted-device.json'
		},
		[
			{
				name: 'scope keys wrapped and opened for the granted device',
				input: {
					account: 'acct',
					scope,
					epoch: 0,
					device: device.deviceId,
					raw: {
						scopeIdBytes: 16,
						scopeIdFill: 7,
						dataKeyBytes: 32,
						dataKeyFill: 1,
						indexKeyBytes: 32,
						indexKeyFill: 2
					}
				},
				output: { grant, commitment: toBase64Url(keys.commitment) }
			}
		]
	);
});

test('Refuses a grant for another device', async () => {
	const { device, grant, chain } = await grantFixture();
	await expect(openSealedGrant({ ...grant, device: 'other' }, device, chain)).rejects.toThrow(
		new SealedError('Grant is for another account or device.')
	);
	const error = 'Grant is for another account or device.';
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-grant',
			symbol: 'openSealedGrant',
			state: 'refuses-a-grant-for-another-device',
			evidence: 'examples-cases',
			file: 'refuses-a-grant-for-another-device.json'
		},
		[{ name: 'grant names another recipient', input: { account: 'acct', device: 'other' }, error }]
	);
});

test('Refuses a tampered ciphertext', async () => {
	const { device, raw, scope, commitment, publicDevice, grant } = await grantFixture();
	const other = await sealedGrant(
		'acct',
		{ ...raw, dataKey: new Uint8Array(32).fill(9) },
		publicDevice
	);
	const chain = {
		account: 'acct',
		seq: 0,
		head: '',
		devices: { [device.deviceId]: { ...publicDevice, active: true } },
		scopes: { [scope]: { epoch: 0, commitments: { 0: commitment }, stale: false } }
	};
	await expect(openSealedGrant({ ...grant, ct: other.ct }, device, chain)).rejects.toThrow(
		new SealedError('Grant failed authentication.')
	);
	const error = 'Grant failed authentication.';
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-grant',
			symbol: 'openSealedGrant',
			state: 'refuses-a-tampered-ciphertext',
			evidence: 'examples-cases',
			file: 'refuses-a-tampered-ciphertext.json'
		},
		[
			{
				name: 'ciphertext from different key bytes',
				input: { original: grant.ct, replacement: other.ct },
				error
			}
		]
	);
});

test('Grant info binds the recipient device', () => {
	const first = new TextDecoder().decode(
		sealedGrantInfo({ account: 'acct', scope: 's', epoch: 0, device: 'd1' })
	);
	const second = new TextDecoder().decode(
		sealedGrantInfo({ account: 'acct', scope: 's', epoch: 0, device: 'd2' })
	);
	expect(first.startsWith('harness/sealed/v1/grant\0')).toBe(true);
	expect(first).not.toBe(second);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-grant',
			symbol: 'sealedGrantInfo',
			state: 'grant-info-binds-the-recipient-device',
			evidence: 'examples-cases',
			file: 'grant-info-binds-the-recipient-device.json'
		},
		[
			{
				name: 'different device identifiers yield distinct grant info',
				input: {
					first: { account: 'acct', scope: 's', epoch: 0, device: 'd1' },
					second: { account: 'acct', scope: 's', epoch: 0, device: 'd2' }
				},
				output: { first, second }
			}
		]
	);
});
