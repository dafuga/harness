import { test } from 'vitest';
import { createVerify, generateKeyPairSync } from 'node:crypto';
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

function decodePart(part: string): string {
	return Buffer.from(part, 'base64url').toString();
}

test('JWT carries the RS256 header and backdated claims', () => {
	const { privateKey } = makeKeyPair();
	const jwt = githubAppJwt('12345', privateKey, 1_700_000_000_999);
	const parts = jwt.split('.');
	expect(parts).toHaveLength(3);
	const header = decodePart(parts[0]);
	const claims = decodePart(parts[1]);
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
				name: 'RS256 header with backdated claims',
				input: { appId: '12345', nowMs: 1_700_000_000_999 },
				output: { header: JSON.parse(header), claims: JSON.parse(claims) }
			}
		]
	);
});

test('signature verifies against the public key', () => {
	const { privateKey, publicKey } = makeKeyPair();
	const jwt = githubAppJwt('1', privateKey, 0);
	const [header, claims, signature] = jwt.split('.');
	const verified = createVerify('RSA-SHA256')
		.update(`${header}.${claims}`)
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
				name: 'signature checks against the public key',
				input: { appId: '1', nowMs: 0 },
				output: { verified: true, unpadded: true }
			}
		]
	);
});

test('unreadable private key throws', () => {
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
				name: 'malformed PEM key is rejected',
				input: { appId: '1', privateKeyPem: 'not-a-key', nowMs: 0 },
				error: 'Node crypto error propagates'
			}
		]
	);
});
