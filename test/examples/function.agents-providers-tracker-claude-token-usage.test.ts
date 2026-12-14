import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerClaudeTokenUsage } from '../../src/utils/agents-providers/trackerClaudeTokenUsage';

test('Counts each message once using its last line and flat rates', () => {
	const lines = [
		JSON.stringify({
			id: 'msg_1',
			model: 'claude-sonnet-5-5-20261101',
			usage: { output_tokens: 5 }
		}),
		'{"type":"user"}',
		JSON.stringify({
			id: 'msg_1',
			model: 'claude-sonnet-5-5-20261101',
			usage: {
				input_tokens: 1000,
				output_tokens: 500,
				cache_read_input_tokens: 2000,
				cache_creation_input_tokens: 100
			}
		})
	];
	const totals = trackerClaudeTokenUsage(lines);
	expect(totals).toMatchObject({
		input_tokens: 1000,
		output_tokens: 500,
		cache_read_tokens: 2000,
		cache_write_tokens: 100
	});
	expect(totals?.cost_usd).toBeCloseTo(0.0076, 10);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-tracker-claude-token-usage',
			symbol: 'trackerClaudeTokenUsage',
			state: 'counts-each-message-once-using-its-last-line-and-flat-rates',
			evidence: 'examples-cases',
			file: 'counts-each-message-once-using-its-last-line-and-flat-rates.json'
		},
		[{ name: 'duplicate message id uses final usage line', input: { lines }, output: totals }]
	);
});

test('Leaves cost empty when a model has no flat rate', () => {
	const lines = [
		JSON.stringify({
			id: 'msg_2',
			model: 'gpt-6.1-terra',
			usage: { input_tokens: 10, output_tokens: 20 }
		}),
		JSON.stringify({ id: 'msg_3', model: 'gpt-6.1-terra', usage: { input_tokens: -5 } })
	];
	const totals = trackerClaudeTokenUsage(lines);
	expect(totals).toMatchObject({ input_tokens: 10, output_tokens: 20, cost_usd: null });
	recordExampleCases(
		{
			unitId: 'function.agents-providers-tracker-claude-token-usage',
			symbol: 'trackerClaudeTokenUsage',
			state: 'leaves-cost-empty-when-a-model-has-no-flat-rate',
			evidence: 'examples-cases',
			file: 'leaves-cost-empty-when-a-model-has-no-flat-rate.json'
		},
		[{ name: 'unknown model price and negative usage', input: { lines }, output: totals }]
	);
});

test('Returns undefined without any usage message', () => {
	const emptyLines: string[] = [];
	const nonUsageLines = ['', '{"type":"system"}'];
	const emptyResult = trackerClaudeTokenUsage(emptyLines);
	const nonUsageResult = trackerClaudeTokenUsage(nonUsageLines);
	expect(emptyResult).toBeUndefined();
	expect(nonUsageResult).toBeUndefined();
	recordExampleCases(
		{
			unitId: 'function.agents-providers-tracker-claude-token-usage',
			symbol: 'trackerClaudeTokenUsage',
			state: 'returns-undefined-without-any-usage-message',
			evidence: 'examples-cases',
			file: 'returns-undefined-without-any-usage-message.json'
		},
		[
			{
				name: 'empty transcript',
				input: { lines: emptyLines },
				output: { isUndefined: emptyResult === undefined }
			},
			{
				name: 'blank and system lines',
				input: { lines: nonUsageLines },
				output: { isUndefined: nonUsageResult === undefined }
			}
		]
	);
});
