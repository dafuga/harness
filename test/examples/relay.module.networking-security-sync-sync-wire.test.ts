import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { toBase64Url } from '../../packages/remote/src/index';
import {
	frameScope,
	isScopeId,
	numbered
} from '../../packages/relay/src/lib/networking-security/sync/syncWire';

const UNIT = 'relay.module.networking-security-sync-sync-wire';
const SYMBOL = 'frameScope';

function meta(state: string) {
	return { unitId: UNIT, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` };
}

function frameOf(length: number, type: number): Uint8Array {
	const frame = new Uint8Array(length);
	frame[0] = type;
	return frame;
}

test('Reads the scope of the shortest valid frame', () => {
	const frame = new Uint8Array(61);
	frame[0] = 2;
	frame.set(
		Uint8Array.from({ length: 16 }, (_, index) => index + 1),
		1
	);
	const scope = frameScope(frame);
	const expected = toBase64Url(frame.slice(1, 17));
	expect(scope).toEqual(expected);
	expect(scope).toHaveLength(22);
	expect(isScopeId(scope ?? '')).toBe(true);
	recordExampleCases(meta('reads-the-scope-of-the-shortest-valid-frame'), [
		{
			name: 'shortest valid frame with scope bytes 1..16',
			input: { frame: Array.from(frame) },
			output: scope
		},
		{
			name: 'scope id accepted by isScopeId',
			input: { value: scope },
			output: isScopeId(scope ?? '')
		}
	]);
});

test('Rejects a short frame or a wrong type byte', () => {
	const short = frameOf(60, 2);
	const wrongType = frameOf(61, 1);
	expect(frameScope(short)).toBeNull();
	expect(frameScope(wrongType)).toBeNull();
	recordExampleCases(meta('rejects-a-short-frame-or-a-wrong-type-byte'), [
		{
			name: '60-byte frame with type byte 2',
			input: { frame: Array.from(short) },
			output: frameScope(short)
		},
		{
			name: '61-byte frame with type byte 1',
			input: { frame: Array.from(wrongType) },
			output: frameScope(wrongType)
		}
	]);
});

test('Prefixes a frame with its big-endian ring number', () => {
	const prefixed = numbered(258, Uint8Array.of(9, 9));
	expect(Array.from(prefixed)).toEqual([0, 0, 0, 0, 0, 0, 1, 2, 9, 9]);
	expect(isScopeId('short')).toBe(false);
	recordExampleCases(meta('prefixes-a-frame-with-its-big-endian-ring-number'), [
		{
			name: 'ring 258 before a two-byte frame',
			input: { ring: 258, frame: [9, 9] },
			output: Array.from(prefixed)
		},
		{
			name: 'short string is not a scope id',
			input: { value: 'short' },
			output: isScopeId('short')
		}
	]);
});
