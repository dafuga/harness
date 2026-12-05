import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerClaudeTokenUsage } from '../../src/utils/agents-providers/trackerClaudeTokenUsage';

const SONNET = 'claude-sonnet-5-5';
const unit = {
	unitId: 'function.agents-providers-tracker-claude-token-usage',
	symbol: 'trackerClaudeTokenUsage',
	evidence: 'examples-cases'
};

function line(id: string, model: string | undefined, usage: Record<string, unknown>): string {
	return JSON.stringify({ id, model, usage });
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases({ ...unit, state, file: `${state}.json` }, cases);
}

test('totals-and-cost totals tokens and prices them at the rung rates', () => {
	const lines = [
		line('m1', SONNET, {
			input_tokens: 1000000,
			output_tokens: 100000,
			cache_read_input_tokens: 1000000,
			cache_creation_input_tokens: 100000
		})
	];
	const result = trackerClaudeTokenUsage(lines);
	expect(result?.input_tokens).toBe(1000000);
	expect(result?.output_tokens).toBe(100000);
	expect(result?.cache_read_tokens).toBe(1000000);
	expect(result?.cache_write_tokens).toBe(100000);
	expect(result?.cost_usd).toBeCloseTo(3.5, 10);
	record('totals-and-cost', [
		{ name: 'one sonnet message with all four counts', input: lines, output: result }
	]);
});

test('last-line-per-id counts a repeated message id once using the last line', () => {
	const lines = [
		line('m1', SONNET, { input_tokens: 10, output_tokens: 1 }),
		line('m1', SONNET, { input_tokens: 10, output_tokens: 50 }),
		line('m2', SONNET, { input_tokens: 5, output_tokens: 5 })
	];
	const result = trackerClaudeTokenUsage(lines);
	expect(result?.input_tokens).toBe(15);
	expect(result?.output_tokens).toBe(55);
	expect(result?.cache_read_tokens).toBe(0);
	expect(result?.cache_write_tokens).toBe(0);
	record('last-line-per-id', [
		{ name: 'repeated m1 keeps the last line, m2 adds once', input: lines, output: result }
	]);
});

test('no-messages returns undefined when there are no usable messages', () => {
	const unusable = [
		'',
		JSON.stringify({ id: 'a' }),
		JSON.stringify({ usage: { input_tokens: 1 } })
	];
	expect(trackerClaudeTokenUsage([])).toBeUndefined();
	expect(trackerClaudeTokenUsage(unusable)).toBeUndefined();
	record('no-messages', [
		{ name: 'empty list', input: [], output: null },
		{ name: 'blank, id-only, and usage-only lines', input: unusable, output: null }
	]);
});

test('invalid-counts turns non-positive or non-integer counts into zero', () => {
	const lines = [
		line('m1', SONNET, {
			input_tokens: -5,
			output_tokens: 1.5,
			cache_read_input_tokens: '7',
			cache_creation_input_tokens: 3
		})
	];
	const result = trackerClaudeTokenUsage(lines);
	expect(result).toEqual({
		input_tokens: 0,
		output_tokens: 0,
		cache_read_tokens: 0,
		cache_write_tokens: 3,
		cost_usd: expect.any(Number)
	});
	expect(result?.cost_usd).toBeCloseTo(0.000012, 12);
	record('invalid-counts', [
		{ name: 'negative, fractional, string, and valid counts', input: lines, output: result }
	]);
});

test('dated-model prices a dated release as its rung', () => {
	const lines = [line('m1', 'claude-sonnet-5-5-20260101', { input_tokens: 1000000 })];
	const result = trackerClaudeTokenUsage(lines);
	expect(result?.cost_usd).toBeCloseTo(2, 10);
	record('dated-model', [
		{ name: 'dated sonnet release input tokens', input: lines, output: result }
	]);
});

test('unpriced-model-null makes cost null while tokens still total', () => {
	const lines = [
		line('m1', 'claude-unknown-x', { input_tokens: 5 }),
		line('m2', SONNET, { input_tokens: 7 })
	];
	const noModel = [line('m3', undefined, { input_tokens: 1 })];
	const result = trackerClaudeTokenUsage(lines);
	const noModelResult = trackerClaudeTokenUsage(noModel);
	expect(result?.input_tokens).toBe(12);
	expect(result?.cost_usd).toBeNull();
	expect(noModelResult?.cost_usd).toBeNull();
	record('unpriced-model-null', [
		{ name: 'unknown model beside a priced sonnet message', input: lines, output: result },
		{ name: 'single message with no model field', input: noModel, output: noModelResult }
	]);
});

test('zero-usage-unpriced keeps cost when a zero-token message is from an unknown model', () => {
	const lines = [
		line('m1', '<synthetic>', { input_tokens: 0 }),
		line('m2', SONNET, { input_tokens: 1000000 })
	];
	const result = trackerClaudeTokenUsage(lines);
	expect(result?.cost_usd).toBeCloseTo(2, 10);
	record('zero-usage-unpriced', [
		{ name: 'zero-token synthetic message beside sonnet input', input: lines, output: result }
	]);
});

test('bad-json throws for a malformed non-empty line', () => {
	const lines = ['{bad'];
	expect(() => trackerClaudeTokenUsage(lines)).toThrow(SyntaxError);
	record('bad-json', [{ name: 'malformed JSON line', input: lines, error: 'SyntaxError' }]);
});
