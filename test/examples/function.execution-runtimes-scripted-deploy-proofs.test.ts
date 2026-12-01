import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { canonical } from '../../src/core/execution-runtimes/scripted-deploy/contracts';
import type { Journal, Proof } from '../../src/core/execution-runtimes/scripted-deploy/contracts';
import {
	signoffScope,
	verifyProof
} from '../../src/core/execution-runtimes/scripted-deploy/proofs';

const SCOPE = 'a'.repeat(64);
const INVALID_AUTHORIZATION =
	'Deployment authorization is absent, stale, or scoped to a different operation.';

function signedProof() {
	const { privateKey, publicKey } = generateKeyPairSync('ed25519');
	const issuer = {
		id: 'daniel',
		publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString()
	};
	const payload = {
		issuer: 'daniel',
		kind: 'approval' as const,
		scope: SCOPE,
		issuedAt: 1000,
		expiresAt: 2000,
		reference: 'ref-1'
	};
	const signature = sign(null, Buffer.from(canonical(payload)), privateKey).toString('base64url');
	return { issuer, payload, proof: { payload, signature } satisfies Proof };
}

test('Accepts a signed proof in scope and in time', () => {
	const { issuer, proof } = signedProof();
	const expected = { kind: 'approval' as const, scope: SCOPE, after: 500 };
	const output = verifyProof(proof, expected, [issuer], 1500);
	expect(output).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-proofs',
			symbol: 'verifyProof',
			state: 'accepts-a-signed-proof-in-scope-and-in-time',
			evidence: 'examples-cases',
			file: 'accepts-a-signed-proof-in-scope-and-in-time.json'
		},
		[
			{
				name: 'trusted issuer signs a current approval for the expected scope',
				input: { proof, expected, trusted: [issuer], now: 1500 },
				output: { isUndefined: output === undefined }
			}
		]
	);
});

test('Rejects a wrong scope or expired proof', () => {
	const { issuer, proof } = signedProof();
	const expected = { kind: 'approval' as const, scope: SCOPE, after: 500 };
	const wrongScope = { ...expected, scope: 'b'.repeat(64) };
	expect(() => verifyProof(proof, wrongScope, [issuer], 1500)).toThrow(INVALID_AUTHORIZATION);
	expect(() => verifyProof(proof, expected, [issuer], 2000)).toThrow(INVALID_AUTHORIZATION);
	expect(() => verifyProof(proof, expected, [], 1500)).toThrow(INVALID_AUTHORIZATION);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-proofs',
			symbol: 'verifyProof',
			state: 'rejects-a-wrong-scope-or-expired-proof',
			evidence: 'examples-cases',
			file: 'rejects-a-wrong-scope-or-expired-proof.json'
		},
		[
			{
				name: 'trusted proof has a different scope',
				input: { proof, expected: wrongScope, trusted: [issuer], now: 1500 },
				error: `ExpectedCliError: ${INVALID_AUTHORIZATION}`
			},
			{
				name: 'proof expires at the verification time',
				input: { proof, expected, trusted: [issuer], now: 2000 },
				error: `ExpectedCliError: ${INVALID_AUTHORIZATION}`
			},
			{
				name: 'issuer is not in the trusted set',
				input: { proof, expected, trusted: [], now: 1500 },
				error: `ExpectedCliError: ${INVALID_AUTHORIZATION}`
			}
		]
	);
});

test('Rejects a signature from another key', () => {
	const { issuer, payload } = signedProof();
	const { privateKey: otherKey } = generateKeyPairSync('ed25519');
	const proof: Proof = {
		payload,
		signature: sign(null, Buffer.from(canonical(payload)), otherKey).toString('base64url')
	};
	const expected = { kind: 'approval' as const, scope: SCOPE, after: 500 };
	expect(() => verifyProof(proof, expected, [issuer], 1500)).toThrow(
		'Deployment authorization signature is invalid.'
	);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-proofs',
			symbol: 'verifyProof',
			state: 'rejects-a-signature-from-another-key',
			evidence: 'examples-cases',
			file: 'rejects-a-signature-from-another-key.json'
		},
		[
			{
				name: 'proof is signed by a key other than the pinned issuer',
				input: { proof, expected, trusted: [issuer], now: 1500 },
				error: 'Deployment authorization signature is invalid.'
			}
		]
	);
});

test('Refuses signoff for an incomplete deploy', () => {
	const record = { phase: 'pending', plan: { action: 'deploy', release: null } } as Journal;
	const message = 'Sign-off requires a completed deploy, including route smoke and cleanup.';
	expect(() => signoffScope(record)).toThrow(message);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-scripted-deploy-proofs',
			symbol: 'signoffScope',
			state: 'refuses-signoff-for-an-incomplete-deploy',
			evidence: 'examples-cases',
			file: 'refuses-signoff-for-an-incomplete-deploy.json'
		},
		[
			{
				name: 'pending deploy has no release or completion evidence',
				input: record,
				error: `ExpectedCliError: ${message}`
			}
		]
	);
});
