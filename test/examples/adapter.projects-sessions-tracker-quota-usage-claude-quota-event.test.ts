import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { claudeQuotaEvent } from '../../src/adapters/projects-sessions/tracker-quota-usage/claudeQuotaEvent';
import type { QuotaJsonRow } from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFields.types';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-claude-quota-event';
const symbol = 'claudeQuotaEvent';
const timestamp = '2026-01-02T03:04:05.000Z';

function baseRow(): QuotaJsonRow {
	return {
		type: 'assistant',
		timestamp,
		message: { id: 'm1', model: 'x', usage: { input_tokens: 1 } }
	};
}

function withoutKey(row: QuotaJsonRow, key: string): QuotaJsonRow {
	const copy = { ...row };
	delete copy[key];
	return copy;
}

function withMessage(message: QuotaJsonRow): QuotaJsonRow {
	return { ...baseRow(), message };
}

test('assistant row with usage becomes a quota event', () => {
	const row: QuotaJsonRow = {
		type: 'assistant',
		timestamp,
		message: {
			id: 'm1',
			model: 'claude-sonnet-x',
			usage: {
				input_tokens: 10,
				output_tokens: 5,
				cache_read_input_tokens: 3,
				cache_creation_input_tokens: 2
			}
		}
	};
	const output = claudeQuotaEvent(row, 's1');
	const expected = {
		id: 'claude:m1',
		model: 'claude-sonnet-x',
		at: Date.parse(timestamp),
		session: 's1',
		tokens: { input: 10, output: 5, cacheRead: 3, cacheWrite: 2 }
	};
	expect(output).toEqual(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'maps-usage',
			evidence: 'examples-cases',
			file: 'maps-usage.json'
		},
		[{ name: 'assistant usage row maps to a claude event', input: { row, session: 's1' }, output }]
	);
});

test('non-assistant or incomplete rows yield no event', () => {
	const cases = [
		{ name: 'type user is ignored', row: { ...baseRow(), type: 'user' } },
		{
			name: 'missing message id is ignored',
			row: withMessage({ model: 'x', usage: { input_tokens: 1 } })
		},
		{
			name: 'numeric message id is ignored',
			row: withMessage({ id: 7, model: 'x', usage: { input_tokens: 1 } })
		},
		{
			name: 'missing model is ignored',
			row: withMessage({ id: 'm1', usage: { input_tokens: 1 } })
		},
		{ name: 'bad timestamp is ignored', row: { ...baseRow(), timestamp: 'bad' } },
		{ name: 'numeric timestamp is ignored', row: { ...baseRow(), timestamp: 1767323045000 } },
		{ name: 'missing message is ignored', row: withoutKey(baseRow(), 'message') }
	];
	const recorded = cases.map(({ name, row }) => {
		const output = claudeQuotaEvent(row, 's1');
		expect(output).toBeUndefined();
		return { name, input: { row, session: 's1' }, output: null };
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'ignored-rows',
			evidence: 'examples-cases',
			file: 'ignored-rows.json'
		},
		recorded
	);
});

test('invalid counts become zero and an all-zero event is dropped', () => {
	const invalidUsage: QuotaJsonRow = {
		input_tokens: -1,
		output_tokens: 1.5,
		cache_read_input_tokens: '7',
		cache_creation_input_tokens: 4
	};
	const zeroUsage: QuotaJsonRow = { input_tokens: 0, output_tokens: 0 };
	const invalidRow = withMessage({ id: 'm1', model: 'x', usage: invalidUsage });
	const zeroRow = withMessage({ id: 'm1', model: 'x', usage: zeroUsage });
	const noUsageRow = withMessage({ id: 'm1', model: 'x' });

	const invalidOutput = claudeQuotaEvent(invalidRow, 's1');
	expect(invalidOutput?.tokens).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 4 });
	expect(claudeQuotaEvent(zeroRow, 's1')).toBeUndefined();
	expect(claudeQuotaEvent(noUsageRow, 's1')).toBeUndefined();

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
				name: 'invalid counts are recorded as zero',
				input: { row: invalidRow, session: 's1' },
				output: invalidOutput
			},
			{ name: 'all-zero usage is dropped', input: { row: zeroRow, session: 's1' }, output: null },
			{
				name: 'message without usage is dropped',
				input: { row: noUsageRow, session: 's1' },
				output: null
			}
		]
	);
});
