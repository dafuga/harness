import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	sealedDevice,
	sealedDevicePublic
} from '../../packages/remote/src/utils/networking-security/sealedDevice';
import { toBase64Url } from '../../packages/remote/src/utils/networking-security/remoteBytes';

function example(
	name: string,
	input: unknown,
	output: unknown
): Parameters<typeof recordExampleCases>[1][number] {
	return { name, input, output };
}

const record = (
	symbol: string,
	state: string,
	file: string,
	entry: Parameters<typeof recordExampleCases>[1][number]
) =>
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-device',
			symbol,
			evidence: 'examples-cases',
			state,
			file
		},
		[entry]
	);

test('Makes non-extractable P-256 pairs by default', async () => {
	const keys = await sealedDevice();
	expect(keys.kem.privateKey.extractable).toBe(false);
	expect(keys.signing.privateKey.extractable).toBe(false);
	expect(keys.kemPublic).toBeInstanceOf(Uint8Array);
	expect(keys.kemPublic).toHaveLength(65);
	expect(keys.kemPublic[0]).toBe(4);
	expect(keys.signingPublic).toBeInstanceOf(Uint8Array);
	expect(keys.signingPublic).toHaveLength(65);
	expect(keys.signingPublic[0]).toBe(4);
	expect(keys.deviceId).toMatch(/^[A-Za-z0-9_-]{22}$/);
	const output = {
		deviceId: keys.deviceId,
		kemPrivateExtractable: keys.kem.privateKey.extractable,
		signingPrivateExtractable: keys.signing.privateKey.extractable,
		kemPublic: toBase64Url(keys.kemPublic),
		signingPublic: toBase64Url(keys.signingPublic)
	};
	record(
		'sealedDevice',
		'makes-non-extractable-p256-pairs-by-default',
		'makes-non-extractable-p256-pairs-by-default.json',
		example('default device keys', {}, output)
	);
});

test('Makes extractable pairs for a recovery device', async () => {
	const keys = await sealedDevice({ extractable: true });
	expect(keys.kem.privateKey.extractable).toBe(true);
	expect(keys.signing.privateKey.extractable).toBe(true);
	const output = {
		deviceId: keys.deviceId,
		kemPrivateExtractable: keys.kem.privateKey.extractable,
		signingPrivateExtractable: keys.signing.privateKey.extractable,
		kemPublic: toBase64Url(keys.kemPublic),
		signingPublic: toBase64Url(keys.signingPublic)
	};
	record(
		'sealedDevice',
		'makes-extractable-pairs-for-a-recovery-device',
		'makes-extractable-pairs-for-a-recovery-device.json',
		example('recovery device keys', { extractable: true }, output)
	);
});

test('Public view encodes keys and sorts scopes', async () => {
	const keys = await sealedDevice();
	const scopes = ['zeta', 'alpha'];
	const view = sealedDevicePublic(keys, 'bot', scopes);
	expect(view).toEqual({
		deviceId: keys.deviceId,
		kemPublic: toBase64Url(keys.kemPublic),
		signingPublic: toBase64Url(keys.signingPublic),
		role: 'bot',
		scopes: ['alpha', 'zeta']
	});
	expect(scopes).toEqual(['zeta', 'alpha']);
	record(
		'sealedDevicePublic',
		'public-view-encodes-keys-and-sorts-scopes',
		'public-view-encodes-keys-and-sorts-scopes.json',
		example(
			'bot device with unordered scopes',
			{
				keys: {
					deviceId: keys.deviceId,
					kemPublic: toBase64Url(keys.kemPublic),
					signingPublic: toBase64Url(keys.signingPublic)
				},
				role: 'bot',
				scopes
			},
			view
		)
	);
});
