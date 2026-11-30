import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { geminiQuotaEvent } from '../../src/adapters/projects-sessions/tracker-quota-usage/geminiQuotaEvent';

const UNIT = 'adapter.projects-sessions-tracker-quota-usage-gemini-quota-event';
const SYMBOL = 'geminiQuotaEvent';
const AT = Date.parse('2026-01-02T03:04:05.000Z');

test('A gemini row folds cached, tool and thought counts', () => {
	const row = {
		type: 'gemini',
		id: 'g1',
		model: 'gemini-x',
		timestamp: '2026-01-02T03:04:05.000Z',
		tokens: { input: 100, cached: 30, tool: 5, output: 7, thoughts: 3 }
	};
	const expected = {
		id: 'gemini:g1',
		model: 'gemini-x',
		at: AT,
		session: 's1',
		tokens: { input: 75, output: 10, cacheRead: 30, cacheWrite: 0 }
	};
	const capped = {
		...row,
		tokens: { input: 100, cached: 500, tool: 5, output: 0, thoughts: 0 }
	};
	expect(geminiQuotaEvent(row, 's1')).toEqual(expected);
	expect(geminiQuotaEvent(capped, 's1')?.tokens).toEqual({
		input: 5,
		output: 0,
		cacheRead: 100,
		cacheWrite: 0
	});
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'gemini-row',
			evidence: 'examples-cases',
			file: 'gemini-row.json'
		},
		[
			{ name: 'cached and tool folded', input: { row, session: 's1' }, output: expected },
			{
				name: 'cached capped at input',
				input: { row: capped, session: 's1' },
				output: geminiQuotaEvent(capped, 's1')
			}
		]
	);
});

test('A PLANNER_RESPONSE row is read from its flat fields', () => {
	const row = {
		type: 'PLANNER_RESPONSE',
		model: 'gemini-y',
		step_index: 4,
		created_at: '2026-01-02T03:04:05.000Z',
		input_tokens: 11,
		output_tokens: 6,
		cache_read_tokens: 2
	};
	const expected = {
		id: 'gemini:s9:4',
		model: 'gemini-y',
		at: AT,
		session: 's9',
		tokens: { input: 11, output: 6, cacheRead: 2, cacheWrite: 0 }
	};
	expect(geminiQuotaEvent(row, 's9')).toEqual(expected);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'planner-response',
			evidence: 'examples-cases',
			file: 'planner-response.json'
		},
		[
			{
				name: 'flat fields read, cached not subtracted',
				input: { row, session: 's9' },
				output: expected
			}
		]
	);
});

test('Other types and incomplete rows yield nothing', () => {
	const cases = [
		{ name: 'user row', row: { type: 'user' } },
		{
			name: 'gemini missing id',
			row: {
				type: 'gemini',
				model: 'm',
				timestamp: '2026-01-02T03:04:05.000Z',
				tokens: { input: 1 }
			}
		},
		{
			name: 'gemini missing model',
			row: { type: 'gemini', id: 'g', timestamp: '2026-01-02T03:04:05.000Z', tokens: { input: 1 } }
		},
		{
			name: 'gemini bad timestamp',
			row: { type: 'gemini', id: 'g', model: 'm', timestamp: 'bad', tokens: { input: 1 } }
		},
		{
			name: 'planner step not a number',
			row: {
				type: 'PLANNER_RESPONSE',
				model: 'm',
				step_index: '4',
				created_at: '2026-01-02T03:04:05.000Z',
				input_tokens: 1
			}
		},
		{
			name: 'planner missing model',
			row: {
				type: 'PLANNER_RESPONSE',
				step_index: 4,
				created_at: '2026-01-02T03:04:05.000Z',
				input_tokens: 1
			}
		},
		{
			name: 'planner missing created_at',
			row: { type: 'PLANNER_RESPONSE', model: 'm', step_index: 4, input_tokens: 1 }
		}
	];
	for (const { row } of cases) expect(geminiQuotaEvent(row, 's')).toBeUndefined();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'rejected-rows',
			evidence: 'examples-cases',
			file: 'rejected-rows.json'
		},
		cases.map(({ name, row }) => ({ name, input: { row, session: 's' }, output: undefined }))
	);
});

test('All-zero events are dropped', () => {
	const gemini = {
		type: 'gemini',
		id: 'g',
		model: 'm',
		timestamp: '2026-01-02T03:04:05.000Z',
		tokens: {}
	};
	const planner = {
		type: 'PLANNER_RESPONSE',
		model: 'm',
		step_index: 4,
		created_at: '2026-01-02T03:04:05.000Z'
	};
	expect(geminiQuotaEvent(gemini, 's')).toBeUndefined();
	expect(geminiQuotaEvent(planner, 's')).toBeUndefined();
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'zero-dropped',
			evidence: 'examples-cases',
			file: 'zero-dropped.json'
		},
		[
			{ name: 'gemini empty tokens', input: { row: gemini, session: 's' }, output: undefined },
			{ name: 'planner no tokens', input: { row: planner, session: 's' }, output: undefined }
		]
	);
});
