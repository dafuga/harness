import { test } from 'vitest';
import { SealedError } from '../../packages/remote/src/models/networking-security/SealedError';
import {
	sealedBucket,
	sealedPadding,
	sealedUnpadding
} from '../../packages/remote/src/utils/networking-security/sealedPadding';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

test('Pads small plaintext to the 256-byte bucket and back', () => {
	const plaintext = Uint8Array.of(1, 2, 3);
	const padded = sealedPadding(plaintext);
	const unpadded = sealedUnpadding(padded);
	expect(padded).toHaveLength(256);
	expect(Array.from(padded.slice(0, 7))).toEqual([0, 0, 0, 3, 1, 2, 3]);
	expect(padded.slice(7).every((byte) => byte === 0)).toBe(true);
	expect(unpadded).toEqual(plaintext);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-padding',
			symbol: 'sealedPadding',
			state: 'pads-small-plaintext-to-the-256-byte-bucket-and-back',
			evidence: 'examples-cases',
			file: 'pads-small-plaintext-to-the-256-byte-bucket-and-back.json'
		},
		[
			{
				name: 'three plaintext bytes round trip in a padded bucket',
				input: { bytes: Array.from(plaintext) },
				output: {
					padded: Array.from(padded),
					unpadded: Array.from(unpadded)
				}
			}
		]
	);
});

test('Chooses doubling buckets then 64 KiB steps', () => {
	const lengths = [0, 252, 253, 65532, 65533];
	const buckets = lengths.map(sealedBucket);
	expect(buckets).toEqual([256, 256, 512, 65536, 131072]);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-padding',
			symbol: 'sealedBucket',
			state: 'chooses-doubling-buckets-then-64-kib-steps',
			evidence: 'examples-cases',
			file: 'chooses-doubling-buckets-then-64-kib-steps.json'
		},
		lengths.map((length) => ({
			name: `plaintext length ${length}`,
			input: { length },
			output: sealedBucket(length)
		}))
	);
});

test('Refuses short, out-of-range or dirty padding', () => {
	const short = new Uint8Array(3);
	const outOfRange = new Uint8Array(256);
	new DataView(outOfRange.buffer).setUint32(0, 300);
	const dirty = sealedPadding(Uint8Array.of(1, 2, 3));
	dirty[200] = 7;
	expect(() => sealedUnpadding(short)).toThrow(new SealedError('Padded plaintext is too short.'));
	expect(() => sealedUnpadding(outOfRange)).toThrow(
		new SealedError('Padded length is out of range.')
	);
	expect(() => sealedUnpadding(dirty)).toThrow(new SealedError('Padding is not zero.'));
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-padding',
			symbol: 'sealedUnpadding',
			state: 'refuses-short-out-of-range-or-dirty-padding',
			evidence: 'examples-cases',
			file: 'refuses-short-out-of-range-or-dirty-padding.json'
		},
		[
			{
				name: 'missing length prefix',
				input: { padded: Array.from(short) },
				error: { name: 'SealedError', message: 'Padded plaintext is too short.' }
			},
			{
				name: 'declared length exceeds buffer',
				input: { padded: Array.from(outOfRange) },
				error: { name: 'SealedError', message: 'Padded length is out of range.' }
			},
			{
				name: 'nonzero trailing padding',
				input: { padded: Array.from(dirty) },
				error: { name: 'SealedError', message: 'Padding is not zero.' }
			}
		]
	);
});
