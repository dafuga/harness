import { createVerify, generateKeyPairSync } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { githubAppJwt } from '../../src/adapters/agents-providers/github-app-adapter/githubAppJwt';

const APP_ID = '12345';
const NOW_MS = 1_700_000_000_500;
const KEY_TIMEOUT = 20_000;
const KEY_DESCRIPTION = 'generated RSA 2048-bit PKCS#8 key (not recorded)';

function generateKeyPair() {
	return generateKeyPairSync('rsa', {
		modulusLength: 2048,
		privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
		publicKeyEncoding: { type: 'spki', format: 'pem' }
	});
}

function decodeSegment(segment: string): unknown {
	return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

test(
	'Signs an RS256 JWT whose claims are one minute before and nine minutes after now',
	() => {
		const { privateKey } = generateKeyPair();
		const token = githubAppJwt(APP_ID, privateKey, NOW_MS);
		const parts = token.split('.');
		const [header = '', claims = ''] = parts;
		expect(parts.length).toBe(3);
		expect(decodeSegment(header)).toEqual({ alg: 'RS256', typ: 'JWT' });
		expect(decodeSegment(claims)).toEqual({
			iat: 1699999940,
			exp: 1700000540,
			iss: APP_ID
		});
		recordExampleCases(
			{
				unitId: 'adapter.agents-providers-github-app-adapter-github-app-jwt',
				symbol: 'githubAppJwt',
				state: 'signs-header-and-payload-with-iat-and-exp-around-now',
				evidence: 'examples-cases',
				file: 'signs-header-and-payload-with-iat-and-exp-around-now.json'
			},
			[
				{
					name: 'signs app JWT for a fixed clock',
					input: { appId: APP_ID, nowMs: NOW_MS, privateKeyPem: KEY_DESCRIPTION },
					output: token
				}
			]
		);
	},
	KEY_TIMEOUT
);

test(
	'Produces a signature the matching public key verifies',
	() => {
		const pair = generateKeyPair();
		const other = generateKeyPair();
		const token = githubAppJwt(APP_ID, pair.privateKey, NOW_MS);
		const [header = '', claims = '', signature = ''] = token.split('.');
		const signingInput = `${header}.${claims}`;
		const verifies = (publicKey: string) =>
			createVerify('RSA-SHA256').update(signingInput).verify(publicKey, signature, 'base64url');
		const matching = verifies(pair.publicKey);
		const mismatched = verifies(other.publicKey);
		expect(matching).toBe(true);
		expect(mismatched).toBe(false);
		recordExampleCases(
			{
				unitId: 'adapter.agents-providers-github-app-adapter-github-app-jwt',
				symbol: 'githubAppJwt',
				state: 'signature-verifies-with-matching-public-key',
				evidence: 'examples-cases',
				file: 'signature-verifies-with-matching-public-key.json'
			},
			[
				{
					name: 'matching public key verifies the RS256 signature',
					input: { signingInput, signature, publicKey: 'signing pair public key' },
					output: matching
				},
				{
					name: 'second generated public key does not verify the signature',
					input: { signingInput, signature, publicKey: 'other pair public key' },
					output: mismatched
				}
			]
		);
	},
	KEY_TIMEOUT
);

test('Throws when the private key is not a PEM key', () => {
	let thrown: unknown;
	try {
		githubAppJwt('1', 'not a key', 0);
	} catch (error) {
		thrown = error;
	}
	expect(thrown).toBeInstanceOf(Error);
	recordExampleCases(
		{
			unitId: 'adapter.agents-providers-github-app-adapter-github-app-jwt',
			symbol: 'githubAppJwt',
			state: 'rejects-invalid-private-key',
			evidence: 'examples-cases',
			file: 'rejects-invalid-private-key.json'
		},
		[
			{
				name: 'non-PEM private key throws an Error',
				input: { appId: '1', nowMs: 0, privateKeyPem: 'not a key' },
				error: thrown instanceof Error ? thrown.name : String(thrown)
			}
		]
	);
});
