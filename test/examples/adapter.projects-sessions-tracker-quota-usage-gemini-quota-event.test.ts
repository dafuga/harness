import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { geminiQuotaEvent } from '../../src/adapters/projects-sessions/tracker-quota-usage/geminiQuotaEvent';
import type { QuotaJsonRow } from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFields.types';

const unitId = 'adapter.projects-sessions-tracker-quota-usage-gemini-quota-event';
const symbol = 'geminiQuotaEvent';
const at = Date.parse('2026-01-02T03:04:05.000Z');

function geminiRow(tokens: QuotaJsonRow): QuotaJsonRow {
	return {
		type: 'gemini',
		id: 'g1',
		model: 'gemini-x',
		timestamp: '2026-01-02T03:04:05.000Z',
		tokens
	};
}

function plannerRow(fields: QuotaJsonRow): QuotaJsonRow {
	return {
		type: 'PLANNER_RESPONSE',
		model: 'gemini-y',
		step_index: 4,
		created_at: '2026-01-02T03:04:05.000Z',
		...fields
	};
}

test('gemini row folds cached, tool and thought counts', () => {
	const row = geminiRow({ input: 100, cached: 30, tool: 5, output: 7, thoughts: 3 });
	const expected = {
		id: 'gemini:g1',
		model: 'gemini-x',
		at,
		session: 's1',
		tokens: { input: 75, output: 10, cacheRead: 30, cacheWrite: 0 }
	};
	expect(geminiQuotaEvent(row, 's1')).toEqual(expected);
	const capped = geminiRow({ input: 100, cached: 500, tool: 5, output: 7, thoughts: 3 });
	const cappedEvent = geminiQuotaEvent(capped, 's1');
	expect(cappedEvent?.tokens).toEqual({ input: 5, output: 10, cacheRead: 100, cacheWrite: 0 });
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'gemini-row',
			evidence: 'examples-cases',
			file: 'gemini-row.json'
		},
		[
			{
				name: 'cached, tool and thought counts fold into the event',
				input: { row, session: 's1' },
				output: expected
			},
			{
				name: 'cached count is capped at input',
				input: { row: capped, session: 's1' },
				output: {
					id: 'gemini:g1',
					model: 'gemini-x',
					at,
					session: 's1',
					tokens: cappedEvent?.tokens
				}
			}
		]
	);
});

test('planner response is read from its flat fields', () => {
	const row = plannerRow({ input_tokens: 11, output_tokens: 6, cache_read_tokens: 2 });
	const expected = {
		id: 'gemini:s9:4',
		model: 'gemini-y',
		at,
		session: 's9',
		tokens: { input: 11, output: 6, cacheRead: 2, cacheWrite: 0 }
	};
	expect(geminiQuotaEvent(row, 's9')).toEqual(expected);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'planner-response',
			evidence: 'examples-cases',
			file: 'planner-response.json'
		},
		[
			{
				name: 'flat planner fields map to an event keyed by session and step',
				input: { row, session: 's9' },
				output: expected
			}
		]
	);
});

test('other types and incomplete rows yield nothing', () => {
	const rejected: Array<{ name: string; row: QuotaJsonRow }> = [
		{ name: 'user row is not a quota event', row: { type: 'user' } },
		{
			name: 'gemini row without id is rejected',
			row: { ...geminiRow({ input: 1 }), id: undefined }
		},
		{
			name: 'gemini row without model is rejected',
			row: { ...geminiRow({ input: 1 }), model: undefined }
		},
		{
			name: 'gemini row with bad timestamp is rejected',
			row: { ...geminiRow({ input: 1 }), timestamp: 'bad' }
		},
		{
			name: 'planner row with string step_index is rejected',
			row: plannerRow({ step_index: '4', input_tokens: 1 })
		},
		{
			name: 'planner row without model is rejected',
			row: plannerRow({ model: undefined, input_tokens: 1 })
		},
		{
			name: 'planner row without created_at is rejected',
			row: plannerRow({ created_at: undefined, input_tokens: 1 })
		}
	];
	for (const { row } of rejected) expect(geminiQuotaEvent(row, 's1')).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejected-rows',
			evidence: 'examples-cases',
			file: 'rejected-rows.json'
		},
		rejected.map(({ name, row }) => ({ name, input: { row, session: 's1' }, output: null }))
	);
});

test('all-zero events are dropped', () => {
	const gemini = geminiRow({});
	const planner = plannerRow({});
	expect(geminiQuotaEvent(gemini, 's1')).toBeUndefined();
	expect(geminiQuotaEvent(planner, 's1')).toBeUndefined();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'zero-dropped',
			evidence: 'examples-cases',
			file: 'zero-dropped.json'
		},
		[
			{
				name: 'gemini row with empty tokens yields no event',
				input: { row: gemini, session: 's1' },
				output: null
			},
			{
				name: 'planner row without token fields yields no event',
				input: { row: planner, session: 's1' },
				output: null
			}
		]
	);
});
