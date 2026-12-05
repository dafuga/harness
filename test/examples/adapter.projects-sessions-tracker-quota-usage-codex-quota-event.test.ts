import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { codexQuotaEvents } from '../../src/adapters/projects-sessions/tracker-quota-usage/codexQuotaEvent';

const UNIT_ID = 'adapter.projects-sessions-tracker-quota-usage-codex-quota-event';
const SYMBOL = 'codexQuotaEvents';
const STAMP = '2026-01-02T03:04:05.000Z';

function usage(input: number, cached: number, output: number) {
	return { input_tokens: input, cached_input_tokens: cached, output_tokens: output };
}

function tick(
	total: ReturnType<typeof usage> | undefined,
	last?: ReturnType<typeof usage>,
	timestamp: string = STAMP
) {
	return {
		type: 'event_msg',
		timestamp,
		payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last } }
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{ unitId: UNIT_ID, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('first tick uses last usage when present, otherwise the total', () => {
	const withLastRow = tick(usage(100, 40, 10), usage(30, 10, 5));
	const withLast = codexQuotaEvents('s1')(withLastRow);
	const withoutLastRow = tick(usage(100, 40, 10), undefined);
	const withoutLast = codexQuotaEvents('s1')(withoutLastRow);
	expect(withLast).toEqual({
		id: 's1:1',
		model: 'unknown',
		at: Date.parse(STAMP),
		session: 's1',
		tokens: { input: 20, output: 5, cacheRead: 10, cacheWrite: 0 }
	});
	expect(withoutLast?.tokens).toEqual({ input: 60, output: 10, cacheRead: 40, cacheWrite: 0 });
	record('first-tick-uses-last', [
		{
			name: 'first tick with last usage reports the last usage',
			input: withLastRow,
			output: withLast
		},
		{
			name: 'first tick without last usage reports the total',
			input: withoutLastRow,
			output: withoutLast
		}
	]);
});

test('later ticks report deltas and an unchanged total emits nothing', () => {
	const read = codexQuotaEvents('s1');
	const firstRow = tick(usage(100, 40, 10));
	const growthRow = tick(usage(150, 60, 25), usage(999, 0, 999));
	const repeatRow = tick(usage(150, 60, 25));
	const nextRow = tick(usage(160, 60, 25));
	const first = read(firstRow);
	const growth = read(growthRow);
	const repeated = read(repeatRow);
	const next = read(nextRow);
	expect(first?.tokens).toEqual({ input: 60, output: 10, cacheRead: 40, cacheWrite: 0 });
	expect(growth).toEqual({
		id: 's1:2',
		model: 'unknown',
		at: Date.parse(STAMP),
		session: 's1',
		tokens: { input: 30, output: 15, cacheRead: 20, cacheWrite: 0 }
	});
	expect(repeated).toBeUndefined();
	expect(next?.id).toBe('s1:3');
	expect(next?.tokens.input).toBe(10);
	record('later-ticks-are-deltas', [
		{ name: 'first cumulative tick reports its total', input: firstRow, output: first },
		{
			name: 'growth tick reports the difference, ignoring last usage',
			input: growthRow,
			output: growth
		},
		{ name: 'repeated total emits nothing', input: repeatRow, output: null },
		{ name: 'next growth tick is the third emitted event', input: nextRow, output: next }
	]);
});

test('a decreasing total is treated as a counter reset', () => {
	const read = codexQuotaEvents('s1');
	read(tick(usage(100, 0, 10)));
	const resetRow = tick(usage(20, 0, 2), usage(7, 0, 1));
	const reset = read(resetRow);
	expect(reset?.tokens).toEqual({ input: 7, output: 1, cacheRead: 0, cacheWrite: 0 });
	const noLast = codexQuotaEvents('s1');
	noLast(tick(usage(100, 0, 10)));
	const noLastRow = tick(usage(5, 0, 1));
	const totalReset = noLast(noLastRow);
	expect(totalReset?.tokens).toEqual({ input: 5, output: 1, cacheRead: 0, cacheWrite: 0 });
	record('counter-reset', [
		{ name: 'decrease with last usage reports the last usage', input: resetRow, output: reset },
		{
			name: 'decrease without last usage reports the new total',
			input: noLastRow,
			output: totalReset
		}
	]);
});

test('model comes from the constructor and then from turn context rows', () => {
	const read = codexQuotaEvents('s1', 'gpt-start');
	const startRow = tick(usage(10, 0, 1));
	const start = read(startRow);
	const contextRow = { type: 'turn_context', payload: { model: 'gpt-new' } };
	const context = read(contextRow);
	const nextRow = tick(usage(20, 0, 1));
	const next = read(nextRow);
	expect(start?.model).toBe('gpt-start');
	expect(context).toBeUndefined();
	expect(next?.model).toBe('gpt-new');
	record('model-from-context', [
		{ name: 'constructor model labels the first token tick', input: startRow, output: start },
		{ name: 'turn context row emits nothing', input: contextRow, output: null },
		{ name: 'later token tick uses the turn context model', input: nextRow, output: next }
	]);
});

test('balance-only and unrelated rows are ignored and cached tokens are capped at input', () => {
	const read = codexQuotaEvents('s1');
	const nullInfoRow = { type: 'event_msg', payload: { type: 'token_count', info: null } };
	const otherRow = { type: 'event_msg', payload: { type: 'other' } };
	const missingOutputRow = {
		type: 'event_msg',
		timestamp: STAMP,
		payload: {
			type: 'token_count',
			info: { total_token_usage: { input_tokens: 5, cached_input_tokens: 0 } }
		}
	};
	expect(read(nullInfoRow)).toBeUndefined();
	expect(read(otherRow)).toBeUndefined();
	expect(read(missingOutputRow)).toBeUndefined();
	const cappedRow = tick(usage(10, 50, 1));
	const capped = codexQuotaEvents('s1')(cappedRow);
	expect(capped?.tokens).toEqual({ input: 0, output: 1, cacheRead: 10, cacheWrite: 0 });
	record('non-token-rows', [
		{ name: 'token count with null info emits nothing', input: nullInfoRow, output: null },
		{ name: 'unrelated event emits nothing', input: otherRow, output: null },
		{ name: 'total missing output tokens emits nothing', input: missingOutputRow, output: null },
		{ name: 'cached tokens are capped at input', input: cappedRow, output: capped }
	]);
});

test('a tick with an unreadable time emits nothing but still updates the baseline', () => {
	const read = codexQuotaEvents('s1');
	const badRow = tick(usage(100, 0, 0), undefined, 'bad');
	const bad = read(badRow);
	const nextRow = tick(usage(130, 0, 0));
	const next = read(nextRow);
	expect(bad).toBeUndefined();
	expect(next).toEqual({
		id: 's1:1',
		model: 'unknown',
		at: Date.parse(STAMP),
		session: 's1',
		tokens: { input: 30, output: 0, cacheRead: 0, cacheWrite: 0 }
	});
	record('bad-timestamp-still-advances', [
		{ name: 'unreadable time emits nothing', input: badRow, output: null },
		{ name: 'next readable tick reports the delta from the bad tick', input: nextRow, output: next }
	]);
});
