import { test } from 'vitest';
import { sealedDevice } from '../../packages/remote/src/utils/networking-security/sealedDevice';
import { SealedError } from '../../packages/remote/src/models/networking-security/SealedError';
import {
	newRecoverySecret,
	openSealedRecovery,
	sealedRecovery
} from '../../packages/remote/src/utils/networking-security/sealedRecovery';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const unitId = 'remote.function.networking-security-sealed-recovery';

test('Opens device keys sealed under the secret', async () => {
	const device = await sealedDevice({ extractable: true });
	const secret = new Uint8Array(32).fill(7);
	const blob = await sealedRecovery(secret, device);
	const opened = await openSealedRecovery(secret, blob);
	expect(blob).toMatch(/^[A-Za-z0-9_-]+$/);
	expect(opened.deviceId).toBe(device.deviceId);
	expect(opened.kemPublic).toEqual(device.kemPublic);
	expect(opened.signingPublic).toEqual(device.signingPublic);
	expect(opened.signing.privateKey.extractable).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol: 'openSealedRecovery',
			state: 'opens-device-keys-sealed-under-the-secret',
			evidence: 'examples-cases',
			file: 'opens-device-keys-sealed-under-the-secret.json'
		},
		[
			{
				name: 'opens the recovery device from its sealed blob',
				input: { secretBytes: secret.length, blob, deviceId: device.deviceId },
				output: {
					deviceId: opened.deviceId,
					kemPublic: Array.from(opened.kemPublic),
					signingPublic: Array.from(opened.signingPublic),
					signingPrivateKeyExtractable: opened.signing.privateKey.extractable
				}
			}
		]
	);
});

test('Rejects the wrong secret', async () => {
	const device = await sealedDevice({ extractable: true });
	const secret = new Uint8Array(32).fill(7);
	const blob = await sealedRecovery(secret, device);
	const wrongSecret = new Uint8Array(32).fill(8);
	let failure = new SealedError('');
	try {
		await openSealedRecovery(wrongSecret, blob);
	} catch (error) {
		if (!(error instanceof SealedError)) throw error;
		failure = error;
	}
	expect(failure).toBeInstanceOf(SealedError);
	expect(failure.message).toBe('Recovery secret does not open this blob.');
	recordExampleCases(
		{
			unitId,
			symbol: 'openSealedRecovery',
			state: 'rejects-the-wrong-secret',
			evidence: 'examples-cases',
			file: 'rejects-the-wrong-secret.json'
		},
		[
			{
				name: 'rejects a blob sealed with another secret',
				input: { secretBytes: wrongSecret.length, blob },
				error: { name: failure.name, message: failure.message }
			}
		]
	);
});

test('Refuses a short recovery secret when sealing', async () => {
	const device = await sealedDevice({ extractable: true });
	const shortSecret = new Uint8Array(16);
	let failure = new SealedError('');
	try {
		await sealedRecovery(shortSecret, device);
	} catch (error) {
		if (!(error instanceof SealedError)) throw error;
		failure = error;
	}
	expect(failure).toBeInstanceOf(SealedError);
	expect(failure.message).toBe('Recovery secret must be 32 bytes.');
	const freshSecret = newRecoverySecret();
	expect(freshSecret).toBeInstanceOf(Uint8Array);
	expect(freshSecret).toHaveLength(32);
	recordExampleCases(
		{
			unitId,
			symbol: 'sealedRecovery',
			state: 'refuses-a-short-recovery-secret-when-sealing',
			evidence: 'examples-cases',
			file: 'refuses-a-short-recovery-secret-when-sealing.json'
		},
		[
			{
				name: 'rejects a 16-byte recovery secret',
				input: { secretBytes: shortSecret.length, deviceId: device.deviceId },
				error: { name: failure.name, message: failure.message }
			}
		]
	);
	recordExampleCases(
		{
			unitId,
			symbol: 'newRecoverySecret',
			state: 'refuses-a-short-recovery-secret-when-sealing',
			evidence: 'examples-cases',
			file: 'refuses-a-short-recovery-secret-when-sealing.json'
		},
		[
			{
				name: 'creates a fresh 32-byte recovery secret',
				input: {},
				output: { bytes: freshSecret.length }
			}
		]
	);
});
