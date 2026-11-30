/**
 * Examples for trackerClaudeTokenUsage(lines). Each state feeds transcript lines to the unit,
 * asserts the totals and flat-rate cost, and records every case with the returned value.
 */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { trackerClaudeTokenUsage } from '../../src/utils/agents-providers/trackerClaudeTokenUsage';

const recorded = {
	unitId: 'function.agents-providers-tracker-claude-token-usage',
	symbol: 'trackerClaudeTokenUsage',
	evidence: 'examples-cases'
};

function line(id: string, model: string | undefined, usage: Record<string, unknown>): string {
	return JSON.stringify({ id, model, usage });
}

function runCase(name: string, lines: readonly string[]) {
	const output = trackerClaudeTokenUsage(lines);
	return { name, input: { lines }, output };
}

test('Totals tokens and prices them at the rung rates', () => {
	const lines = [
		line('m1', 'claude-sonnet-5-5', {
			input_tokens: 1000000,
			output_tokens: 100000,
			cache_read_input_tokens: 1000000,
			cache_creation_input_tokens: 100000
		})
	];
	const output = trackerClaudeTokenUsage(lines);
	expect(output).toMatchObject({
		input_tokens: 1000000,
		output_tokens: 100000,
		cache_read_tokens: 1000000,
		cache_write_tokens: 100000
	});
	expect(output?.cost_usd).toBeCloseTo(3.5, 10);
	recordExampleCases(
		{
			...recorded,
			state: 'totals-and-cost',
			file: 'totals-and-cost.json'
		},
		[runCase('one sonnet message with all four counts', lines)]
	);
});

test('A repeated message id counts once using the last line', () => {
	const lines = [
		line('m1', 'claude-sonnet-5-5', { input_tokens: 10, output_tokens: 1 }),
		line('m1', 'claude-sonnet-5-5', { input_tokens: 10, output_tokens: 50 }),
		line('m2', 'claude-sonnet-5-5', { input_tokens: 5, output_tokens: 5 })
	];
	const output = trackerClaudeTokenUsage(lines);
	expect(output).toMatchObject({
		input_tokens: 15,
		output_tokens: 55,
		cache_read_tokens: 0,
		cache_write_tokens: 0
	});
	recordExampleCases(
		{
			...recorded,
			state: 'last-line-per-id',
			file: 'last-line-per-id.json'
		},
		[runCase('repeated m1 counted once with its last counts, plus m2', lines)]
	);
});

test('Returns undefined when there are no usable messages', () => {
	const malformedLines = [
		'',
		JSON.stringify({ id: 'a' }),
		JSON.stringify({ usage: { input_tokens: 1 } })
	];
	expect(trackerClaudeTokenUsage([])).toBeUndefined();
	expect(trackerClaudeTokenUsage(malformedLines)).toBeUndefined();
	recordExampleCases(
		{
			...recorded,
			state: 'no-messages',
			file: 'no-messages.json'
		},
		[runCase('no lines', []), runCase('empty, missing id and missing usage', malformedLines)]
	);
});

test('Non-positive or non-integer counts become zero', () => {
	const lines = [
		line('m1', 'claude-sonnet-5-5', {
			input_tokens: -5,
			output_tokens: 1.5,
			cache_read_input_tokens: '7',
			cache_creation_input_tokens: 3
		})
	];
	const output = trackerClaudeTokenUsage(lines);
	expect(output).toMatchObject({
		input_tokens: 0,
		output_tokens: 0,
		cache_read_tokens: 0,
		cache_write_tokens: 3
	});
	expect(output?.cost_usd).toBeCloseTo(0.000012, 12);
	recordExampleCases(
		{
			...recorded,
			state: 'invalid-counts',
			file: 'invalid-counts.json'
		},
		[runCase('negative, fractional and string counts with one valid cache write', lines)]
	);
});

test('A dated release is priced as its rung', () => {
	const lines = [line('m1', 'claude-sonnet-5-5-20260101', { input_tokens: 1000000 })];
	const output = trackerClaudeTokenUsage(lines);
	expect(output?.cost_usd).toBeCloseTo(2, 10);
	recordExampleCases(
		{
			...recorded,
			state: 'dated-model',
			file: 'dated-model.json'
		},
		[runCase('dated sonnet release with one million input tokens', lines)]
	);
});

test('Any unpriced model with tokens makes cost null while tokens still total', () => {
	const mixed = [
		line('m1', 'claude-unknown-x', { input_tokens: 5 }),
		line('m2', 'claude-sonnet-5-5', { input_tokens: 7 })
	];
	const noModel = [line('m1', undefined, { input_tokens: 1 })];
	const mixedOutput = trackerClaudeTokenUsage(mixed);
	expect(mixedOutput?.input_tokens).toBe(12);
	expect(mixedOutput?.cost_usd).toBeNull();
	expect(trackerClaudeTokenUsage(noModel)?.cost_usd).toBeNull();
	recordExampleCases(
		{
			...recorded,
			state: 'unpriced-model-null',
			file: 'unpriced-model-null.json'
		},
		[
			runCase('unknown model beside a sonnet model', mixed),
			runCase('single line without a model field', noModel)
		]
	);
});

test('A zero-token message from an unknown model does not clear cost', () => {
	const lines = [
		line('m1', '<synthetic>', { input_tokens: 0 }),
		line('m2', 'claude-sonnet-5-5', { input_tokens: 1000000 })
	];
	const output = trackerClaudeTokenUsage(lines);
	expect(output?.cost_usd).toBeCloseTo(2, 10);
	recordExampleCases(
		{
			...recorded,
			state: 'zero-usage-unpriced',
			file: 'zero-usage-unpriced.json'
		},
		[runCase('zero-token synthetic message beside one sonnet million', lines)]
	);
});

test('A malformed non-empty line throws', () => {
	expect(() => trackerClaudeTokenUsage(['{bad'])).toThrow(SyntaxError);
	recordExampleCases(
		{
			...recorded,
			state: 'bad-json',
			file: 'bad-json.json'
		},
		[{ name: 'malformed JSON line', input: { lines: ['{bad'] }, error: new SyntaxError() }]
	);
});
