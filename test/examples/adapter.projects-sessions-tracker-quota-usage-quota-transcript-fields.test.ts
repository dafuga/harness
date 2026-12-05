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
const symbol = 'quotaAttempt';
const h = 'a'.repeat(64);

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('attempt hash is read from worktree and brief paths, slash or dash separated', () => {
	const inputs = [
		`/x/attempts/${h}/worktree`,
		`-x-attempts-${h}-worktree`,
		`attempts/${h}/brief.md now`,
		`C:\\x\\attempts\\${h}\\worktree\\src`
	];
	for (const input of inputs) expect(quotaAttempt(input)).toBe(h);
	record(
		'attempt-from-path',
		inputs.map((input, index) => ({
			name: `attempt path ${index + 1} yields its hash`,
			input,
			output: h
		}))
	);
});

test('other text and non-string values give no attempt hash', () => {
	const inputs: unknown[] = [
		`/x/attempts/${h}/worktrees`,
		`/x/attempts/${h}`,
		`/x/myattempts/${h}/worktree`,
		`/x/attempts/${'a'.repeat(63)}/worktree`,
		`/x/attempts/${'A'.repeat(64)}/worktree`,
		5,
		undefined
	];
	for (const input of inputs) expect(quotaAttempt(input as never)).toBeUndefined();
	record(
		'attempt-rejected',
		inputs.map((input, index) => ({
			name: `rejected input ${index + 1} yields no hash`,
			input,
			output: 'undefined'
		}))
	);
});

test('quotaObject and quotaLine only return plain objects', () => {
	const plain = { a: 1 };
	expect(quotaObject(plain)).toBe(plain);
	for (const value of [[1], null, 'x', 3, undefined]) {
		expect(quotaObject(value as never)).toEqual({});
	}
	expect(quotaLine('{"a":1}')).toEqual({ a: 1 });
	expect(quotaLine('not json')).toEqual({});
	expect(quotaLine('[1]')).toEqual({});
	record('object-and-line', [
		{ name: 'plain object is returned as the same object', input: plain, output: plain },
		{ name: 'array is rejected by quotaObject', input: [1], output: {} },
		{ name: 'null is rejected by quotaObject', input: null, output: {} },
		{ name: 'string is rejected by quotaObject', input: 'x', output: {} },
		{ name: 'number is rejected by quotaObject', input: 3, output: {} },
		{ name: 'undefined is rejected by quotaObject', input: undefined, output: {} },
		{ name: 'JSON object line parses to an object', input: '{"a":1}', output: { a: 1 } },
		{ name: 'invalid JSON line gives empty object', input: 'not json', output: {} },
		{ name: 'JSON array line gives empty object', input: '[1]', output: {} }
	]);
});

test('counts accept only non-negative safe integers and timestamps only strings', () => {
	const timestamp = '2026-01-02T03:04:05.000Z';
	expect(quotaCount(5)).toBe(5);
	expect(quotaCount(0)).toBe(0);
	const rejectedCounts: unknown[] = [-1, 1.5, '5', Number.MAX_SAFE_INTEGER + 1, NaN, undefined];
	for (const value of rejectedCounts) expect(quotaCount(value as never)).toBe(0);
	expect(quotaTimestamp(timestamp)).toBe(Date.parse(timestamp));
	expect(quotaTimestamp(123)).toBeNaN();
	expect(quotaTimestamp('bad')).toBeNaN();
	record('count-and-timestamp', [
		{ name: 'safe integer count is kept', input: 5, output: 5 },
		{ name: 'zero count is kept', input: 0, output: 0 },
		{ name: 'negative count gives zero', input: -1, output: 0 },
		{ name: 'fractional count gives zero', input: 1.5, output: 0 },
		{ name: 'string count gives zero', input: '5', output: 0 },
		{ name: 'unsafe integer count gives zero', input: Number.MAX_SAFE_INTEGER + 1, output: 0 },
		{ name: 'NaN count gives zero', input: NaN, output: 0 },
		{ name: 'undefined count gives zero', input: undefined, output: 0 },
		{
			name: 'ISO string parses to epoch milliseconds',
			input: timestamp,
			output: Date.parse(timestamp)
		},
		{ name: 'numeric timestamp is NaN', input: 123, output: 'NaN' },
		{ name: 'unparseable string is NaN', input: 'bad', output: 'NaN' }
	]);
});

test('session ids are a 24-hex digest of provider and value', () => {
	const session = quotaSession('claude', 'abc');
	expect(session).toBe('2ce06946efc0323c1ef8f0b6');
	expect(session).toBe(createHash('sha256').update('claude:abc').digest('hex').slice(0, 24));
	expect(session).not.toBe(quotaSession('codex', 'abc'));
	record('session-hash', [
		{
			name: 'claude session id is the 24-hex digest',
			input: { provider: 'claude', value: 'abc' },
			output: session
		},
		{
			name: 'provider changes the session id',
			input: { provider: 'codex', value: 'abc' },
			output: quotaSession('codex', 'abc')
		}
	]);
});
