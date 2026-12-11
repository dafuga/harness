import { generateKeyPairSync, createVerify } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { githubAppJwt } from '../../src/adapters/agents-providers/github-app-adapter/githubAppJwt';

const unitId = 'adapter.agents-providers-github-app-adapter-github-app-jwt';
const symbol = 'githubAppJwt';

function makeKeyPair() {
	return generateKeyPairSync('rsa', {
		modulusLength: 2048,
		privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
		publicKeyEncoding: { type: 'spki', format: 'pem' }
	});
}

test('The JWT carries the RS256 header and backdated claims', () => {
	const { privateKey } = makeKeyPair();
	const jwt = githubAppJwt('12345', privateKey, 1_700_000_000_999);
	const parts = jwt.split('.');
	expect(parts).toHaveLength(3);
	const header = Buffer.from(parts[0], 'base64url').toString();
	const claims = Buffer.from(parts[1], 'base64url').toString();
	expect(header).toBe('{"alg":"RS256","typ":"JWT"}');
	expect(claims).toBe('{"iat":1699999940,"exp":1700000540,"iss":"12345"}');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'header-and-claims',
			evidence: 'examples-cases',
			file: 'header-and-claims.json'
		},
		[
			{
				name: 'sign with app id 12345 at 1700000000999 ms',
				input: { appId: '12345', nowMs: 1_700_000_000_999 },
				output: { header, claims }
			}
		]
	);
});

test('The signature verifies against the public key', () => {
	const { privateKey, publicKey } = makeKeyPair();
	const jwt = githubAppJwt('1', privateKey, 0);
	const [headerPart, claimsPart, signature] = jwt.split('.');
	const verified = createVerify('RSA-SHA256')
		.update(`${headerPart}.${claimsPart}`)
		.verify(publicKey, signature, 'base64url');
	expect(verified).toBe(true);
	expect(signature).toMatch(/^[A-Za-z0-9_-]+$/);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'signature-verifies',
			evidence: 'examples-cases',
			file: 'signature-verifies.json'
		},
		[
			{
				name: 'RS256 signature verifies with the public key',
				input: { appId: '1', nowMs: 0 },
				output: { verified, unpadded: !signature.includes('=') }
			}
		]
	);
});

test('An unreadable private key throws', () => {
	expect(() => githubAppJwt('1', 'not-a-key', 0)).toThrow();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'invalid-key-throws',
			evidence: 'examples-cases',
			file: 'invalid-key-throws.json'
		},
		[
			{
				name: 'unreadable PEM is rejected',
				input: { appId: '1', privateKeyPem: 'not-a-key', nowMs: 0 },
				error: 'throws'
			}
		]
	);
});
