import { createHash } from 'node:crypto';
import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	quotaAttempt,
	quotaCount,
	quotaLine,
	quotaObject,
	quotaSession,
	quotaTimestamp
} from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFields';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-quota-transcript-fields';
const hash = 'a'.repeat(64);

test('attempt-from-path', () => {
	const cases = [
		{ name: 'slash separated worktree path', input: `/x/attempts/${hash}/worktree` },
		{ name: 'dash separated worktree path', input: `-x-attempts-${hash}-worktree` },
		{ name: 'brief path followed by text', input: `attempts/${hash}/brief.md now` },
		{ name: 'windows worktree path', input: `C:\\x\\attempts\\${hash}\\worktree\\src` }
	];
	for (const { input } of cases) expect(quotaAttempt(input)).toBe(hash);
	recordExampleCases(
		{
			unitId,
			symbol: 'quotaAttempt',
			state: 'attempt-from-path',
			evidence: 'examples-cases',
			file: 'attempt-from-path.json'
		},
		cases.map(({ name, input }) => ({ name, input, output: hash }))
	);
});

test('attempt-rejected', () => {
	const cases = [
		{ name: 'worktrees suffix is rejected', input: `/x/attempts/${hash}/worktrees` },
		{ name: 'bare attempt directory is rejected', input: `/x/attempts/${hash}` },
		{ name: 'prefix word before attempts is rejected', input: `/x/myattempts/${hash}/worktree` },
		{ name: 'short digest is rejected', input: `/x/attempts/${'a'.repeat(63)}/worktree` },
		{ name: 'uppercase digest is rejected', input: `/x/attempts/${'A'.repeat(64)}/worktree` },
		{ name: 'number is rejected', input: 5 },
		{ name: 'undefined is rejected', input: undefined }
	];
	for (const { input } of cases) expect(quotaAttempt(input)).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol: 'quotaAttempt',
			state: 'attempt-rejected',
			evidence: 'examples-cases',
			file: 'attempt-rejected.json'
		},
		cases.map(({ name, input }) => ({ name, input, output: undefined }))
	);
});

test('object-and-line', () => {
	const row = { a: 1 };
	expect(quotaObject(row)).toBe(row);
	for (const input of [[1], null, 'x', 3, undefined])
		expect(quotaObject(input as never)).toEqual({});
	expect(quotaLine('{"a":1}')).toEqual({ a: 1 });
	expect(quotaLine('not json')).toEqual({});
	expect(quotaLine('[1]')).toEqual({});
	recordExampleCases(
		{
			unitId,
			symbol: 'quotaObject',
			state: 'object-and-line',
			evidence: 'examples-cases',
			file: 'object-and-line.json'
		},
		[
			{ name: 'plain object is returned unchanged', input: row, output: row },
			{ name: 'array is coerced to an empty object', input: [1], output: {} },
			{ name: 'null is coerced to an empty object', input: null, output: {} },
			{ name: 'valid JSON object line is parsed', input: '{"a":1}', output: { a: 1 } },
			{ name: 'invalid JSON line becomes an empty object', input: 'not json', output: {} },
			{ name: 'JSON array line becomes an empty object', input: '[1]', output: {} }
		]
	);
});

test('count-and-timestamp', () => {
	const iso = '2026-01-02T03:04:05.000Z';
	expect(quotaCount(5)).toBe(5);
	expect(quotaCount(0)).toBe(0);
	for (const input of [-1, 1.5, '5', Number.MAX_SAFE_INTEGER + 1, NaN, undefined]) {
		expect(quotaCount(input as never)).toBe(0);
	}
	expect(quotaTimestamp(iso)).toEqual(Date.parse(iso));
	expect(quotaTimestamp(123)).toBeNaN();
	expect(quotaTimestamp('bad')).toBeNaN();
	recordExampleCases(
		{
			unitId,
			symbol: 'quotaCount',
			state: 'count-and-timestamp',
			evidence: 'examples-cases',
			file: 'count-and-timestamp.json'
		},
		[
			{ name: 'safe non-negative integer is kept', input: 5, output: 5 },
			{ name: 'negative number becomes zero', input: -1, output: 0 },
			{ name: 'fractional number becomes zero', input: 1.5, output: 0 },
			{ name: 'numeric string becomes zero', input: '5', output: 0 },
			{ name: 'unsafe integer becomes zero', input: Number.MAX_SAFE_INTEGER + 1, output: 0 },
			{ name: 'ISO timestamp parses to epoch milliseconds', input: iso, output: Date.parse(iso) },
			{ name: 'numeric timestamp is NaN', input: 123, output: 'NaN' },
			{ name: 'unparseable timestamp is NaN', input: 'bad', output: 'NaN' }
		]
	);
});

test('session-hash', () => {
	const digest = quotaSession('claude', 'abc');
	expect(digest).toBe('2ce06946efc0323c1ef8f0b6');
	expect(digest).toBe(createHash('sha256').update('claude:abc').digest('hex').slice(0, 24));
	expect(digest).not.toBe(quotaSession('codex', 'abc'));
	recordExampleCases(
		{
			unitId,
			symbol: 'quotaSession',
			state: 'session-hash',
			evidence: 'examples-cases',
			file: 'session-hash.json'
		},
		[
			{ name: 'claude session digest is a 24-hex prefix', input: 'claude:abc', output: digest },
			{
				name: 'codex session digest differs for the same value',
				input: 'codex:abc',
				output: quotaSession('codex', 'abc')
			}
		]
	);
});
