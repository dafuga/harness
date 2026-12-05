import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeQuotaEvent } from '../../src/adapters/projects-sessions/tracker-quota-usage/claudeQuotaEvent';
import type { QuotaJsonRow } from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFields.types';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-claude-quota-event';
const symbol = 'claudeQuotaEvent';
const timestamp = '2026-01-02T03:04:05.000Z';

function assistantRow(message: unknown, type: unknown = 'assistant', at: unknown = timestamp) {
	return { type, timestamp: at, message } as unknown as QuotaJsonRow;
}

function baseRow(usage: unknown = { input_tokens: 1 }) {
	return assistantRow({ id: 'm1', model: 'x', usage });
}

function rowWithoutMessage() {
	return { type: 'assistant', timestamp } as unknown as QuotaJsonRow;
}

function variantRows(): Array<{ name: string; row: QuotaJsonRow }> {
	const withMessage = (patch: Record<string, unknown>) =>
		assistantRow({ id: 'm1', model: 'x', usage: { input_tokens: 1 }, ...patch });
	const messageWithoutModel = assistantRow({ id: 'm1', usage: { input_tokens: 1 } });
	const messageWithoutId = assistantRow({ model: 'x', usage: { input_tokens: 1 } });
	return [
		{
			name: 'user row is ignored',
			row: assistantRow({ id: 'm1', model: 'x', usage: { input_tokens: 1 } }, 'user')
		},
		{ name: 'numeric message id is ignored', row: withMessage({ id: 42 }) },
		{ name: 'missing message id is ignored', row: messageWithoutId },
		{ name: 'missing model is ignored', row: messageWithoutModel },
		{
			name: 'bad timestamp is ignored',
			row: assistantRow({ id: 'm1', model: 'x', usage: { input_tokens: 1 } }, 'assistant', 'bad')
		},
		{
			name: 'numeric timestamp is ignored',
			row: assistantRow({ id: 'm1', model: 'x', usage: { input_tokens: 1 } }, 'assistant', 1)
		},
		{ name: 'missing message is ignored', row: rowWithoutMessage() }
	];
}

test('maps an assistant row with usage to a quota event', () => {
	const row = assistantRow({
		id: 'm1',
		model: 'claude-sonnet-x',
		usage: {
			input_tokens: 10,
			output_tokens: 5,
			cache_read_input_tokens: 3,
			cache_creation_input_tokens: 2
		}
	});
	const event = claudeQuotaEvent(row, 's1');
	expect(event).toEqual({
		id: 'claude:m1',
		model: 'claude-sonnet-x',
		at: Date.parse(timestamp),
		session: 's1',
		tokens: { input: 10, output: 5, cacheRead: 3, cacheWrite: 2 }
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'maps-usage',
			evidence: 'examples-cases',
			file: 'maps-usage.json'
		},
		[{ name: 'assistant row with usage', input: { row, session: 's1' }, output: event }]
	);
});

test('ignores non-assistant or incomplete rows', () => {
	const rows = variantRows();
	const results = rows.map(({ row }) => claudeQuotaEvent(row, 's1'));
	for (const result of results) expect(result).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'ignored-rows',
			evidence: 'examples-cases',
			file: 'ignored-rows.json'
		},
		rows.map(({ name, row }) => ({ name, input: { row, session: 's1' }, output: undefined }))
	);
});

test('invalid counts become zero and an all-zero event is dropped', () => {
	const invalid = baseRow({
		input_tokens: -1,
		output_tokens: 1.5,
		cache_read_input_tokens: '7',
		cache_creation_input_tokens: 4
	});
	const zeroed = baseRow({ input_tokens: 0, output_tokens: 0 });
	const noUsage = assistantRow({ id: 'm1', model: 'x' });
	const invalidEvent = claudeQuotaEvent(invalid, 's1');
	expect(invalidEvent?.tokens).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 4 });
	expect(claudeQuotaEvent(zeroed, 's1')).toBeUndefined();
	expect(claudeQuotaEvent(noUsage, 's1')).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'invalid-counts-zero',
			evidence: 'examples-cases',
			file: 'invalid-counts-zero.json'
		},
		[
			{
				name: 'invalid counts are zeroed',
				input: { row: invalid, session: 's1' },
				output: invalidEvent
			},
			{
				name: 'all-zero usage is dropped',
				input: { row: zeroed, session: 's1' },
				output: undefined
			},
			{
				name: 'message without usage is dropped',
				input: { row: noUsage, session: 's1' },
				output: undefined
			}
		]
	);
});
