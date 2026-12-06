import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	checkEnrollCommit,
	sealedEnrollCommit,
	sealedSas
} from '../../packages/remote/src/utils/networking-security/sealedSas';
import type { SealedEnrollKeys } from '../../packages/remote/src/models/networking-security/Sealed.types';

const request: SealedEnrollKeys = {
	kemPublic: new Uint8Array(65).fill(4),
	signingPublic: new Uint8Array(65).fill(5)
};

const record = (symbol: string, state: string, cases: Parameters<typeof recordExampleCases>[1]) =>
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-sas',
			symbol,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);

test('Derives the same six-digit code for the same inputs', async () => {
	const input = {
		request,
		requestNonce: new Uint8Array(32).fill(1),
		approverSigningPublic: new Uint8Array(65).fill(6),
		approverNonce: new Uint8Array(32).fill(2)
	};
	const first = await sealedSas(input);
	const second = await sealedSas(input);
	expect(first).toBe(second);
	expect(first).toMatch(/^\d{6}$/);
	record('sealedSas', 'derives-the-same-six-digit-code-for-the-same-inputs', [
		{ name: 'same enrollment keys and nonces twice', input, output: { first, second } }
	]);
});

test('Opens a matching enrollment commitment only', async () => {
	const nonce = new Uint8Array(32).fill(3);
	const commitment = await sealedEnrollCommit(request, nonce);
	expect(commitment).toMatch(/^[0-9a-f]{64}$/);
	const matching = await checkEnrollCommit(request, nonce, commitment);
	const wrongNonce = new Uint8Array(32).fill(9);
	const mismatching = await checkEnrollCommit(request, wrongNonce, commitment);
	expect(matching).toBe(true);
	expect(mismatching).toBe(false);
	const state = 'opens-a-matching-enrollment-commitment-only';
	record('sealedEnrollCommit', state, [
		{
			name: 'new device keys and private nonce',
			input: { keys: request, nonce: Array.from(nonce) },
			output: commitment
		}
	]);
	record('checkEnrollCommit', state, [
		{
			name: 'matching and mismatching revealed nonces',
			input: {
				keys: request,
				nonce: Array.from(nonce),
				wrongNonce: Array.from(wrongNonce),
				commitment
			},
			output: { matching, mismatching }
		}
	]);
});

test('Rejects short nonces and a wrong-size approver key', async () => {
	const cases = [
		{
			input: {
				request,
				requestNonce: new Uint8Array(32).fill(1),
				approverSigningPublic: new Uint8Array(65).fill(6),
				approverNonce: new Uint8Array(16)
			},
			message: 'Nonces must be 32 bytes.'
		},
		{
			input: {
				request,
				requestNonce: new Uint8Array(32).fill(1),
				approverSigningPublic: new Uint8Array(33),
				approverNonce: new Uint8Array(32).fill(2)
			},
			message: 'Approver key must be 65 bytes.'
		}
	];
	const observed: { name: string; message: string }[] = [];
	for (const { input, message } of cases) {
		let caught: unknown;
		try {
			await sealedSas(input);
		} catch (error) {
			caught = error;
		}
		expect(caught).toMatchObject({ name: 'SealedError', message });
		if (!(caught instanceof Error)) throw new Error('Expected an Error instance.');
		observed.push({ name: caught.name, message: caught.message });
	}
	const state = 'rejects-short-nonces-and-a-wrong-size-approver-key';
	record(
		'sealedSas',
		state,
		cases.map(({ input }, index) => ({
			name: `invalid enrollment input ${index + 1}`,
			input,
			output: observed[index]
		}))
	);
});
