import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { groupAttentionLines } from '../../src/helpers/attention-timing/groupAttentionLines';

test('Keeps the newest line per item and orders by kind', () => {
	const lines = [
		{ kind: 'done', itemId: 'a', atMs: 100 },
		{ kind: 'needs_daniel', itemId: 'b', atMs: 300 },
		{ kind: 'needs_daniel', itemId: 'b', atMs: 200 },
		{ kind: 'blocked', itemId: 'c', atMs: 50 }
	];
	const result = groupAttentionLines(lines);
	expect(result.lines).toEqual([
		{ kind: 'needs_daniel', itemId: 'b', atMs: 300 },
		{ kind: 'blocked', itemId: 'c', atMs: 50 },
		{ kind: 'done', itemId: 'a', atMs: 100 }
	]);
	expect(result.counts).toEqual({ needs_daniel: 1, blocked: 1, done: 1 });
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-group-attention-lines',
			symbol: 'groupAttentionLines',
			state: 'keeps-newest-line-per-item-and-orders-by-kind',
			evidence: 'examples-cases',
			file: 'keeps-newest-line-per-item-and-orders-by-kind.json'
		},
		[{ name: 'lines with a duplicate item and kind', input: { lines }, output: result }]
	);
});

test('Returns zero counts for no lines', () => {
	const result = groupAttentionLines([]);
	expect(result).toEqual({ lines: [], counts: { needs_daniel: 0, blocked: 0, done: 0 } });
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-group-attention-lines',
			symbol: 'groupAttentionLines',
			state: 'returns-zero-counts-for-no-lines',
			evidence: 'examples-cases',
			file: 'returns-zero-counts-for-no-lines.json'
		},
		[{ name: 'no attention lines', input: { lines: [] }, output: result }]
	);
});

test('Puts unknown kinds last and counts them', () => {
	const lines = [
		{ kind: 'other', itemId: 'x', atMs: 1 },
		{ kind: 'launch_wait', itemId: 'y', atMs: 5 },
		{ kind: 'done', itemId: 'z', atMs: 9 }
	];
	const result = groupAttentionLines(lines);
	expect(result.lines.map((line) => line.kind)).toEqual(['launch_wait', 'done', 'other']);
	expect(result.counts).toEqual({ needs_daniel: 0, blocked: 0, done: 1, launch_wait: 1, other: 1 });
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-group-attention-lines',
			symbol: 'groupAttentionLines',
			state: 'puts-unknown-kinds-last-and-counts-them',
			evidence: 'examples-cases',
			file: 'puts-unknown-kinds-last-and-counts-them.json'
		},
		[{ name: 'known and unknown kinds', input: { lines }, output: result }]
	);
});

test('Later line wins a timestamp tie', () => {
	const lines = [
		{ kind: 'blocked', itemId: 'a', atMs: 10, note: 'first' },
		{ kind: 'blocked', itemId: 'a', atMs: 10, note: 'second' }
	];
	const result = groupAttentionLines(lines);
	expect(result.lines).toHaveLength(1);
	expect(result.lines[0].note).toBe('second');
	recordExampleCases(
		{
			unitId: 'helper.attention-timing-group-attention-lines',
			symbol: 'groupAttentionLines',
			state: 'later-line-wins-a-timestamp-tie',
			evidence: 'examples-cases',
			file: 'later-line-wins-a-timestamp-tie.json'
		},
		[{ name: 'two blocked lines tied by item and timestamp', input: { lines }, output: result }]
	);
});
