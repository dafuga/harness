import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { codexQuotaEvents } from '../../src/adapters/projects-sessions/tracker-quota-usage/codexQuotaEvent';
import type { QuotaJsonRow } from '../../src/adapters/projects-sessions/tracker-quota-usage/quotaTranscriptFields.types';

const UNIT_ID = 'adapter.projects-sessions-tracker-quota-usage-codex-quota-event';
const SYMBOL = 'codexQuotaEvents';
const TIMESTAMP = '2026-01-02T03:04:05.000Z';

function usage(input: number, cached: number, output: number) {
	return { input_tokens: input, cached_input_tokens: cached, output_tokens: output };
}

function tick(total: unknown, last?: unknown, timestamp: unknown = TIMESTAMP): QuotaJsonRow {
	return {
		type: 'event_msg',
		timestamp,
		payload: { type: 'token_count', info: { total_token_usage: total, last_token_usage: last } }
	} as QuotaJsonRow;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('first tick uses last usage when present, otherwise the total', () => {
	const read = codexQuotaEvents('s1');
	const event = read(tick(usage(100, 40, 10), usage(30, 10, 5)));
	expect(event).toEqual({
		id: 's1:1',
		model: 'unknown',
		at: Date.parse(TIMESTAMP),
		session: 's1',
		tokens: { input: 20, output: 5, cacheRead: 10, cacheWrite: 0 }
	});
	const fresh = codexQuotaEvents('s1')(tick(usage(100, 40, 10), undefined));
	expect(fresh?.tokens).toEqual({ input: 60, output: 10, cacheRead: 40, cacheWrite: 0 });
	record('first-tick-uses-last', [
		{
			name: 'growing first tick reports last usage',
			input: 'total 100/40/10, last 30/10/5',
			output: event
		},
		{ name: 'first tick without last reports total', input: 'total 100/40/10', output: fresh }
	]);
});

test('later ticks are deltas and an unchanged total emits nothing', () => {
	const read = codexQuotaEvents('s1');
	read(tick(usage(100, 40, 10)));
	const second = read(tick(usage(150, 60, 25), usage(999, 0, 999)));
	expect(second?.id).toBe('s1:2');
	expect(second?.tokens).toEqual({ input: 30, output: 15, cacheRead: 20, cacheWrite: 0 });
	const repeated = read(tick(usage(150, 60, 25)));
	expect(repeated).toBeUndefined();
	const third = read(tick(usage(160, 60, 25)));
	expect(third?.id).toBe('s1:3');
	expect(third?.tokens.input).toBe(10);
	record('later-ticks-are-deltas', [
		{
			name: 'growth tick reports the difference',
			input: 'total 150/60/25 after 100/40/10',
			output: second
		},
		{ name: 'repeated total emits nothing', input: 'total 150/60/25 again', output: repeated },
		{ name: 'next growth counts emitted events only', input: 'total 160/60/25', output: third }
	]);
});

test('a decreasing total is treated as a reset', () => {
	const read = codexQuotaEvents('s1');
	read(tick(usage(100, 0, 10)));
	const reset = read(tick(usage(20, 0, 2), usage(7, 0, 1)));
	expect(reset?.tokens).toEqual({ input: 7, output: 1, cacheRead: 0, cacheWrite: 0 });
	const noLast = codexQuotaEvents('s1');
	noLast(tick(usage(100, 0, 10)));
	const fallback = noLast(tick(usage(5, 0, 1)));
	expect(fallback?.tokens).toEqual({ input: 5, output: 1, cacheRead: 0, cacheWrite: 0 });
	record('counter-reset', [
		{
			name: 'decrease uses last usage',
			input: 'total 100/0/10 then 20/0/2, last 7/0/1',
			output: reset
		},
		{
			name: 'decrease without last uses total',
			input: 'total 100/0/10 then 5/0/1',
			output: fallback
		}
	]);
});

test('the model comes from the constructor and then turn_context rows', () => {
	const read = codexQuotaEvents('s1', 'gpt-start');
	const first = read(tick(usage(10, 0, 1)));
	expect(first?.model).toBe('gpt-start');
	expect(read({ type: 'turn_context', payload: { model: 'gpt-new' } })).toBeUndefined();
	const next = read(tick(usage(20, 0, 2)));
	expect(next?.model).toBe('gpt-new');
	record('model-from-context', [
		{ name: 'constructor model is used first', input: 'constructor gpt-start', output: first },
		{ name: 'turn_context model applies to next tick', input: 'turn_context gpt-new', output: next }
	]);
});

test('balance-only and unrelated rows are ignored and cached is capped at input', () => {
	const read = codexQuotaEvents('s1');
	const nullInfo = read({ type: 'event_msg', payload: { type: 'token_count', info: null } });
	const other = read({ type: 'event_msg', payload: { type: 'other' } });
	const missingOutput = read(tick({ input_tokens: 5, cached_input_tokens: 0 }));
	expect(nullInfo).toBeUndefined();
	expect(other).toBeUndefined();
	expect(missingOutput).toBeUndefined();
	const capped = codexQuotaEvents('s1')(tick(usage(10, 50, 1)));
	expect(capped?.tokens).toEqual({ input: 0, output: 1, cacheRead: 10, cacheWrite: 0 });
	record('non-token-rows', [
		{ name: 'null info row is ignored', input: 'token_count with info null', output: nullInfo },
		{ name: 'unrelated event is ignored', input: 'other payload type', output: other },
		{
			name: 'total without output is ignored',
			input: 'total missing output_tokens',
			output: missingOutput
		},
		{ name: 'cached tokens capped at input', input: 'total 10/50/1', output: capped }
	]);
});

test('a tick with an unreadable time emits nothing but updates the baseline', () => {
	const read = codexQuotaEvents('s1');
	const bad = read(tick(usage(100, 0, 0), undefined, 'bad'));
	expect(bad).toBeUndefined();
	const next = read(tick(usage(130, 0, 0)));
	expect(next?.id).toBe('s1:1');
	expect(next?.tokens.input).toBe(30);
	record('bad-timestamp-still-advances', [
		{ name: 'unreadable timestamp emits nothing', input: 'total 100/0/0 at bad time', output: bad },
		{ name: 'baseline advanced by bad tick', input: 'total 130/0/0', output: next }
	]);
});
