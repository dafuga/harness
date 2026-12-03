import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerQuotaUsage } from '../../src/utils/projects-sessions/trackerQuotaUsage';

const at = 100000000000;
const hourMs = 3600000;

function tokens(input: number, output = 0) {
	return { input, output, cacheRead: 0, cacheWrite: 0 };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{
			unitId: 'function.projects-sessions-tracker-quota-usage',
			symbol: 'trackerQuotaUsage',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
}

test('Events are weighted by list price into hour and day windows', () => {
	const events = [
		{
			id: 'a',
			session: 's1',
			itemId: 'item1',
			model: 'claude-sonnet-5-5',
			at: at - 1000,
			tokens: { input: 1000000, output: 100000, cacheRead: 0, cacheWrite: 0 }
		},
		{ id: 'b', session: 's2', model: 'gpt-6.1-luna', at: at - 7200000, tokens: tokens(500) }
	];
	const r = trackerQuotaUsage(events, at);
	const A = { tokens: 1100000, weight: 3, unpricedTokens: 0 };
	expect(r.hour).toEqual({
		models: [{ model: 'Claude Sonnet', ...A }],
		consumers: [{ session: 'item1', itemId: 'item1', ...A }]
	});
	expect(r.day.models).toEqual([
		{ model: 'Claude Sonnet', ...A },
		{ model: 'Codex Luna', tokens: 500, weight: 0, unpricedTokens: 500 }
	]);
	expect(r.day.consumers[1]).toEqual({
		session: 's2',
		tokens: 500,
		weight: 0,
		unpricedTokens: 500
	});
	record('hour-and-day-windows', [
		{ name: 'hour window keeps only the recent Sonnet event', input: { at }, output: r.hour },
		{ name: 'day window adds the unpriced Luna event', input: { at }, output: r.day }
	]);
});

test('Repeated ids keep the latest record, and future and boundary events are dropped', () => {
	const tk = (n: number) => tokens(n);
	const base = { session: 's', model: 'x' };
	const events = [
		{ ...base, id: 'a', at: at - 10, tokens: tk(1) },
		{ ...base, id: 'a', at: at - 5, tokens: tk(7) },
		{ ...base, id: 'a', at: at - 8, tokens: tk(100) },
		{ ...base, id: 'future', at: at + 1, tokens: tk(50) },
		{ ...base, id: 'edge', at: at - hourMs, tokens: tk(3) }
	];
	const r = trackerQuotaUsage(events, at);
	expect(r.hour.models).toEqual([
		{ model: 'Other models', tokens: 7, weight: 0, unpricedTokens: 7 }
	]);
	expect(r.day.models[0].tokens).toBe(10);
	record('dedupe-and-cutoffs', [
		{ name: 'latest duplicate wins and future event is dropped', input: { at }, output: r.hour },
		{
			name: 'day total keeps the latest duplicate and the edge event',
			input: { at },
			output: r.day
		}
	]);
});

test('Only the priced Gemini preview has weight, with a higher tier above 200k input', () => {
	const gemini = (model: string, input: number) =>
		trackerQuotaUsage([{ id: 'g', session: 's', model, at, tokens: tokens(input) }], at).hour
			.models[0];
	const base = gemini('gemini-3.1-pro-preview', 100000);
	const high = gemini('gemini-3.1-pro-preview', 300000);
	const unpriced = gemini('gemini-2.5-pro', 100000);
	expect(base).toEqual({
		model: 'Gemini',
		tokens: 100000,
		weight: expect.any(Number),
		unpricedTokens: 0
	});
	expect(base.weight).toBeCloseTo(0.2);
	expect(high.weight).toBeCloseTo(1.2);
	expect(unpriced.weight).toBe(0);
	expect(unpriced.unpricedTokens).toBe(unpriced.tokens);
	record('gemini-pricing-tiers', [
		{
			name: 'preview at 100k input is priced at the base tier',
			input: { input: 100000 },
			output: base
		},
		{
			name: 'preview above 200k input uses the higher tier',
			input: { input: 300000 },
			output: high
		},
		{
			name: 'unpriced Gemini model has no weight',
			input: { model: 'gemini-2.5-pro' },
			output: unpriced
		}
	]);
});

test('Only the 250 heaviest consumers are kept and truncation is flagged', () => {
	const events = Array.from({ length: 251 }, (_, i) => ({
		id: `e${i + 1}`,
		session: `s${i + 1}`,
		model: 'x',
		at,
		tokens: tokens(i + 1)
	}));
	const r = trackerQuotaUsage(events, at);
	expect(r.hour.consumers).toHaveLength(250);
	expect(r.hour.consumers[0].session).toBe('s251');
	expect(r.hour.consumers.some(({ session }) => session === 's1')).toBe(false);
	expect(r.hour.consumerListTruncated).toBe(true);
	const full = trackerQuotaUsage(events.slice(0, 250), at);
	expect('consumerListTruncated' in full.hour).toBe(false);
	record('consumer-cap', [
		{
			name: '251 sessions are capped at the 250 heaviest',
			input: { count: 251 },
			output: r.hour.consumers.length
		},
		{
			name: 'with 250 sessions the truncation flag is absent',
			input: { count: 250 },
			output: full.hour
		}
	]);
});
