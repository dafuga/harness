import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { RawScopeKeys } from '../../packages/remote/src/models/networking-security/Sealed.types';
import {
	newScopeKeys,
	scopeCommitment,
	scopeName,
	sealedObjectId,
	sealedScopeKeys,
	sealedU32
} from '../../packages/remote/src/utils/networking-security/sealedScopeKeys';
const raw: RawScopeKeys = {
	scopeId: new Uint8Array(16).fill(1),
	epoch: 2,
	dataKey: new Uint8Array(32).fill(2),
	indexKey: new Uint8Array(32).fill(3)
};

const bytes = (value: Uint8Array) => Array.from(value);
const rawInput = {
	scopeId: bytes(raw.scopeId),
	epoch: raw.epoch,
	dataKey: bytes(raw.dataKey),
	indexKey: bytes(raw.indexKey)
};

test('Imports raw keys with their commitment', async () => {
	const keys = await sealedScopeKeys(raw);
	const commitment = await scopeCommitment(raw);
	const name = scopeName(keys);
	expect(keys.epoch).toBe(2);
	expect(keys.scopeId).toEqual(raw.scopeId);
	expect(keys.scopeId).not.toBe(raw.scopeId);
	expect(keys.commitment).toHaveLength(32);
	expect(keys.commitment).toEqual(commitment);
	expect(keys.dataKey.extractable).toBe(false);
	expect(keys.indexKey.extractable).toBe(false);
	expect(name).toBe('AQEBAQEBAQEBAQEBAQEBAQ');
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'sealedScopeKeys',
			state: 'imports-raw-keys-with-their-commitment',
			evidence: 'examples-cases',
			file: 'imports-raw-keys-with-their-commitment.json'
		},
		[
			{
				name: 'raw scope keys import as non-extractable keys with a bound commitment',
				input: { raw: rawInput },
				output: {
					scopeId: bytes(keys.scopeId),
					epoch: keys.epoch,
					commitment: bytes(keys.commitment),
					dataKeyExtractable: keys.dataKey.extractable,
					indexKeyExtractable: keys.indexKey.extractable
				}
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'scopeCommitment',
			state: 'imports-raw-keys-with-their-commitment',
			evidence: 'examples-cases',
			file: 'imports-raw-keys-with-their-commitment.json'
		},
		[
			{
				name: 'same raw scope input hashes to the imported commitment',
				input: { raw: rawInput },
				output: bytes(commitment)
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'scopeName',
			state: 'imports-raw-keys-with-their-commitment',
			evidence: 'examples-cases',
			file: 'imports-raw-keys-with-their-commitment.json'
		},
		[
			{
				name: 'encodes the imported scope identifier',
				input: { scopeId: bytes(keys.scopeId) },
				output: name
			}
		]
	);
});
test('Gives a stable object id per kind and local id', async () => {
	const keys = await sealedScopeKeys(raw);
	const first = await sealedObjectId(keys, 'item', 'abc');
	const repeat = await sealedObjectId(keys, 'item', 'abc');
	const other = await sealedObjectId(keys, 'item', 'abd');
	expect(first).toHaveLength(32);
	expect(repeat).toEqual(first);
	expect(other).not.toEqual(first);
	await expect(sealedObjectId(keys, 'a\0b', 'x')).rejects.toThrow(
		'Object kind cannot contain NUL.'
	);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'sealedObjectId',
			state: 'gives-a-stable-object-id-per-kind-and-local-id',
			evidence: 'examples-cases',
			file: 'gives-a-stable-object-id-per-kind-and-local-id.json'
		},
		[
			{
				name: 'same kind and local id repeat while a changed local id differs',
				input: { kind: 'item', localId: 'abc', changedLocalId: 'abd' },
				output: { first: bytes(first), repeat: bytes(repeat), other: bytes(other) }
			}
		]
	);
});
test('Rotates to the next epoch keeping scope and index', () => {
	const fresh = newScopeKeys();
	const rotated = newScopeKeys(raw);
	expect(fresh.epoch).toBe(0);
	expect(fresh.scopeId).toHaveLength(16);
	expect(fresh.dataKey).toHaveLength(32);
	expect(fresh.indexKey).toHaveLength(32);
	expect(rotated.epoch).toBe(3);
	expect(rotated.scopeId).toEqual(raw.scopeId);
	expect(rotated.indexKey).toEqual(raw.indexKey);
	expect(rotated.dataKey).toHaveLength(32);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'newScopeKeys',
			state: 'rotates-to-the-next-epoch-keeping-scope-and-index',
			evidence: 'examples-cases',
			file: 'rotates-to-the-next-epoch-keeping-scope-and-index.json'
		},
		[
			{
				name: 'fresh generation and rotation preserve their required shapes and scope identity',
				input: { fresh: true, rotatingEpoch: raw.epoch },
				output: {
					fresh: {
						scopeId: bytes(fresh.scopeId),
						epoch: fresh.epoch,
						dataKey: bytes(fresh.dataKey),
						indexKey: bytes(fresh.indexKey)
					},
					rotated: {
						scopeId: bytes(rotated.scopeId),
						epoch: rotated.epoch,
						dataKey: bytes(rotated.dataKey),
						indexKey: bytes(rotated.indexKey)
					}
				}
			}
		]
	);
});
test('Rejects wrong key sizes and bad epochs', async () => {
	const malformed = { ...raw, dataKey: new Uint8Array(16) };
	await expect(sealedScopeKeys(malformed)).rejects.toThrow('Scope key sizes are wrong.');
	expect(() => sealedU32(-1)).toThrow('Epoch is out of range.');
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'sealedScopeKeys',
			state: 'rejects-wrong-key-sizes-and-bad-epochs',
			evidence: 'examples-cases',
			file: 'rejects-wrong-key-sizes-and-bad-epochs.json'
		},
		[
			{
				name: 'rejects a short data key',
				input: { dataKeyLength: malformed.dataKey.length },
				error: { name: 'SealedError', message: 'Scope key sizes are wrong.' }
			}
		]
	);
	recordExampleCases(
		{
			unitId: 'remote.function.networking-security-sealed-scope-keys',
			symbol: 'sealedU32',
			state: 'rejects-wrong-key-sizes-and-bad-epochs',
			evidence: 'examples-cases',
			file: 'rejects-wrong-key-sizes-and-bad-epochs.json'
		},
		[
			{
				name: 'rejects a negative epoch',
				input: { epoch: -1 },
				error: { name: 'SealedError', message: 'Epoch is out of range.' }
			}
		]
	);
});
