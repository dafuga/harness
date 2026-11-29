import { test } from 'vitest';
import { groupAttentionLines } from '../../src/helpers/attention-timing/groupAttentionLines';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';

const line = (kind: string, itemId: string, atMs: number) => ({ kind, itemId, atMs });

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-group-attention-lines',
			symbol: 'groupAttentionLines',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Returns an empty batch with zero counts', () => {
	const input: ReturnType<typeof line>[] = [];
	const output = groupAttentionLines(input);
	expect(output).toEqual({
		lines: [],
		counts: { needs_daniel: 0, blocked: 0, done: 0 }
	});
	record('returns-an-empty-batch-with-zero-counts', [{ name: 'no-lines', input, output }]);
});

test('Orders lines by kind and then by time', () => {
	const input = [
		line('done', 'd', 1),
		line('blocked', 'b', 5),
		line('needs_daniel', 'n2', 9),
		line('needs_daniel', 'n1', 2),
		line('launch_wait', 'l', 3)
	];
	const output = groupAttentionLines(input);
	expect(output.lines.map((l) => `${l.kind}:${l.itemId}`)).toEqual([
		'needs_daniel:n1',
		'needs_daniel:n2',
		'launch_wait:l',
		'blocked:b',
		'done:d'
	]);
	record('orders-lines-by-kind-and-then-by-time', [{ name: 'mixed-kinds', input, output }]);
});

test('Keeps the newest line per item and kind', () => {
	const input = [
		line('needs_daniel', 'a', 100),
		line('needs_daniel', 'a', 300),
		line('needs_daniel', 'a', 200)
	];
	const output = groupAttentionLines(input);
	expect(output.lines).toEqual([line('needs_daniel', 'a', 300)]);
	record('keeps-the-newest-line-per-item-and-kind', [
		{ name: 'same-item-three-times', input, output }
	]);
});

test('Puts unknown kinds last and counts them', () => {
	const input = [line('zeta', 'z', 1), line('done', 'd', 2), line('needs_daniel', 'n', 3)];
	const output = groupAttentionLines(input);
	expect(output.lines.map((l) => l.kind)).toEqual(['needs_daniel', 'done', 'zeta']);
	expect(output.counts).toEqual({ needs_daniel: 1, blocked: 0, done: 1, zeta: 1 });
	record('puts-unknown-kinds-last-and-counts-them', [{ name: 'unknown-kind-last', input, output }]);
});

test('Returns the given line objects in a new array', () => {
	const first = line('done', 'd', 1);
	const second = line('blocked', 'b', 2);
	const input = [first, second];
	const output = groupAttentionLines(input);
	expect(output.lines).not.toBe(input);
	expect(output.lines[0]).toBe(second);
	expect(output.lines[1]).toBe(first);
	record('returns-the-given-line-objects-in-a-new-array', [
		{ name: 'same-object-identity', input, output }
	]);
});

test('Current behaviour mixes counts with object members and merges NUL keys', () => {
	// Pins current behaviour: counts is a plain object, so inherited members leak into
	// the counts for kinds such as "toString", and an item id and kind that contain a
	// NUL byte can collide with another pair and merge into one line.
	const inherited = line('toString', 'x', 1);
	const inheritedInput = [inherited];
	const inheritedOutput = groupAttentionLines(inheritedInput);
	const collideA = line('y\u0000z', 'x', 1);
	const collideB = line('z', 'x\u0000y', 2);
	const collideInput = [collideA, collideB];
	const collideOutput = groupAttentionLines(collideInput);
	expect(inheritedOutput.counts.toString).toBe('function toString() { [native code] }1');
	expect(collideOutput.lines).toEqual([collideB]);
	record('current-behaviour-mixes-counts-with-object-members-and-merges-nul-keys', [
		{ name: 'inherited-member-count', input: inheritedInput, output: inheritedOutput },
		{ name: 'nul-key-collision', input: collideInput, output: collideOutput }
	]);
});
