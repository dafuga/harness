import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	openSealedRecord,
	recordHeaderBytes,
	sealedRecord,
	sealedRecordHeader
} from '../../packages/remote/src/utils/networking-security/sealedRecord';
import { sealedScopeKeys } from '../../packages/remote/src/utils/networking-security/sealedScopeKeys';

const unitId = 'remote.function.networking-security-sealed-record';
const rawKeys = {
	scopeId: new Uint8Array(16).fill(1),
	epoch: 2,
	dataKey: new Uint8Array(32).fill(2),
	indexKey: new Uint8Array(32).fill(3)
};
const recordHeader = { objectId: new Uint8Array(32).fill(7), revision: 3n };
const value = { title: 'hi', n: 1 };

function recordCases(
	symbol: string,
	state: string,
	cases: Parameters<typeof recordExampleCases>[1]
) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function thrownMessage(action: () => unknown): string {
	try {
		action();
	} catch (error) {
		if (error instanceof Error) return error.message;
	}
	throw new Error('Expected the call to throw');
}

function serialHeader(header: ReturnType<typeof sealedRecordHeader>) {
	return {
		scopeId: Array.from(header.scopeId),
		epoch: header.epoch,
		objectId: Array.from(header.objectId),
		revision: header.revision.toString()
	};
}

test('Opens a record it sealed', async () => {
	const keys = await sealedScopeKeys(rawKeys);
	const envelope = await sealedRecord(keys, recordHeader, value);
	const opened = await openSealedRecord<typeof value>(keys, envelope);
	const header = sealedRecordHeader(envelope);
	expect(opened.value).toEqual(value);
	expect(opened.header.epoch).toBe(2);
	expect(opened.header.revision).toBe(3n);
	expect(header.objectId).toEqual(new Uint8Array(32).fill(7));
	recordCases('openSealedRecord', 'opens-a-record-it-sealed', [
		{
			name: 'opens a value sealed for the matching scope and epoch',
			input: {
				rawKeys,
				envelope: Array.from(envelope),
				value
			},
			output: { header: serialHeader(opened.header), value: opened.value }
		}
	]);
	recordCases('sealedRecord', 'opens-a-record-it-sealed', [
		{
			name: 'seals the JSON value into a v1 envelope',
			input: {
				header: { objectId: Array.from(recordHeader.objectId), revision: '3' },
				value
			},
			output: Array.from(envelope)
		}
	]);
	recordCases('sealedRecordHeader', 'opens-a-record-it-sealed', [
		{
			name: 'reads the clear header from the envelope',
			input: { envelope: Array.from(envelope) },
			output: serialHeader(header)
		}
	]);
});

test('Rejects a tampered envelope', async () => {
	const keys = await sealedScopeKeys(rawKeys);
	const envelope = await sealedRecord(keys, recordHeader, value);
	const tampered = envelope.slice();
	tampered[tampered.length - 1] ^= 1;
	await expect(openSealedRecord(keys, tampered)).rejects.toThrow('Record failed authentication.');
	let message = '';
	try {
		await openSealedRecord(keys, tampered);
	} catch (error) {
		if (error instanceof Error) message = error.message;
	}
	recordCases('openSealedRecord', 'rejects-a-tampered-envelope', [
		{
			name: 'rejects an envelope whose final ciphertext byte changed',
			input: { envelope: Array.from(tampered) },
			error: { message }
		}
	]);
});

test('Rejects other scope keys', async () => {
	const keys = await sealedScopeKeys(rawKeys);
	const other = await sealedScopeKeys({ ...rawKeys, scopeId: new Uint8Array(16).fill(9) });
	const envelope = await sealedRecord(keys, recordHeader, value);
	await expect(openSealedRecord(other, envelope)).rejects.toThrow(
		'Record belongs to other scope keys.'
	);
	let message = '';
	try {
		await openSealedRecord(other, envelope);
	} catch (error) {
		if (error instanceof Error) message = error.message;
	}
	recordCases('openSealedRecord', 'rejects-other-scope-keys', [
		{
			name: 'refuses keys with a different scope id',
			input: { otherScopeId: Array.from(other.scopeId), envelope: Array.from(envelope) },
			error: { message }
		}
	]);
});

test('Refuses a header with wrong id sizes', () => {
	const wrong = {
		scopeId: new Uint8Array(16),
		epoch: 0,
		objectId: new Uint8Array(31),
		revision: 0n
	};
	const invalidHeaderError = thrownMessage(() => recordHeaderBytes(wrong));
	expect(invalidHeaderError).toBe('Record header ids have the wrong size.');
	const valid = { ...wrong, objectId: new Uint8Array(32) };
	const bytes = recordHeaderBytes(valid);
	expect(bytes).toHaveLength(61);
	expect(bytes[0]).toBe(1);
	recordCases('recordHeaderBytes', 'refuses-a-header-with-wrong-id-sizes', [
		{
			name: 'rejects a 31-byte object id',
			input: {
				...wrong,
				scopeId: Array.from(wrong.scopeId),
				objectId: Array.from(wrong.objectId),
				revision: '0'
			},
			error: { message: invalidHeaderError }
		},
		{
			name: 'encodes a valid header as v1',
			input: {
				...valid,
				scopeId: Array.from(valid.scopeId),
				objectId: Array.from(valid.objectId),
				revision: '0'
			},
			output: Array.from(bytes)
		}
	]);
});
