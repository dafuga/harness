import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import { addressHash } from '../../src/lib/networking-security/hubPushBrowser';

const unitId = 'hub.module.networking-security-hub-push-browser';
const endpoint = 'https://push.example/abc';
const emptyDigest = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

test('Hashes an endpoint to lowercase SHA-256 hex', async () => {
	const actual = await addressHash(endpoint);
	const expected = createHash('sha256').update(endpoint).digest('hex');
	expect(actual).toBe(expected);
	expect(actual).toMatch(/^[0-9a-f]{64}$/);
	recordExampleCases(
		{
			unitId,
			symbol: 'addressHash',
			state: 'hashes-an-endpoint-to-lowercase-sha-256-hex',
			evidence: 'examples-cases',
			file: 'hashes-an-endpoint-to-lowercase-sha-256-hex.json'
		},
		[
			{
				name: 'push endpoint is hashed to SHA-256 hex',
				input: { address: endpoint },
				output: actual
			}
		]
	);
});

test('Hashes an empty address', async () => {
	const actual = await addressHash('');
	expect(actual).toBe(emptyDigest);
	recordExampleCases(
		{
			unitId,
			symbol: 'addressHash',
			state: 'hashes-an-empty-address',
			evidence: 'examples-cases',
			file: 'hashes-an-empty-address.json'
		},
		[
			{
				name: 'empty address hashes to the SHA-256 of no bytes',
				input: { address: '' },
				output: actual
			}
		]
	);
});
