import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { trackerQuotaUsage } from '../../src/utils/projects-sessions/trackerQuotaUsage';
import type { QuotaUsageEvent } from '../../src/utils/projects-sessions/trackerQuotaUsage.types';

const unitId = 'function.projects-sessions-tracker-quota-usage';
const symbol = 'trackerQuotaUsage';
const at = 100_000_000_000;

function tokens(input: number) {
	return { input, output: 0, cacheRead: 0, cacheWrite: 0 };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('hour and day windows weight events by list price', () => {
	const events: QuotaUsageEvent[] = [
		{
			id: 'a',
			session: 's1',
			itemId: 'item1',
			model: 'claude-sonnet-5-5',
			at: at - 1000,
			tokens: { input: 1_000_000, output: 100_000, cacheRead: 0, cacheWrite: 0 }
		},
		{
			id: 'b',
			session: 's2',
			model: 'gpt-6.1-luna',
			at: at - 7_200_000,
			tokens: { input: 500, output: 0, cacheRead: 0, cacheWrite: 0 }
		}
	];
	const r = trackerQuotaUsage(events, at);
	const A = { tokens: 1_100_000, weight: 3, unpricedTokens: 0 };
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
		{ name: 'hour and day windows weight events by list price', input: events, output: r }
	]);
});

test('repeated ids keep the latest record and boundary events are dropped', () => {
	const base = { session: 's', model: 'x' };
	const events: QuotaUsageEvent[] = [
		{ id: 'a', ...base, at: at - 10, tokens: tokens(1) },
		{ id: 'a', ...base, at: at - 5, tokens: tokens(7) },
		{ id: 'a', ...base, at: at - 8, tokens: tokens(100) },
		{ id: 'future', ...base, at: at + 1, tokens: tokens(50) },
		{ id: 'edge', ...base, at: at - 3_600_000, tokens: tokens(3) }
	];
	const r = trackerQuotaUsage(events, at);
	expect(r.hour.models).toEqual([
		{ model: 'Other models', tokens: 7, weight: 0, unpricedTokens: 7 }
	]);
	expect(r.day.models[0].tokens).toBe(10);
	record('dedupe-and-cutoffs', [
		{ name: 'latest repeated id wins and future or boundary events drop', input: events, output: r }
	]);
});

test('only the priced Gemini preview carries weight and higher tier applies above 200k input', () => {
	const gemini = (model: string, input: number): QuotaUsageEvent[] => [
		{ id: 'g', session: 's', model, at, tokens: tokens(input) }
	];
	const small = trackerQuotaUsage(gemini('gemini-3.1-pro-preview', 100_000), at);
	const large = trackerQuotaUsage(gemini('gemini-3.1-pro-preview', 300_000), at);
	const other = trackerQuotaUsage(gemini('gemini-2.5-pro', 100_000), at);
	expect(small.hour.models[0]).toMatchObject({
		model: 'Gemini',
		tokens: 100_000,
		unpricedTokens: 0
	});
	expect(small.hour.models[0].weight).toBeCloseTo(0.2);
	expect(large.hour.models[0].weight).toBeCloseTo(1.2);
	expect(other.hour.models[0].weight).toBe(0);
	expect(other.hour.models[0].unpricedTokens).toBe(other.hour.models[0].tokens);
	record('gemini-pricing-tiers', [
		{
			name: 'priced preview at small input',
			input: gemini('gemini-3.1-pro-preview', 100_000),
			output: small
		},
		{
			name: 'priced preview above 200k input',
			input: gemini('gemini-3.1-pro-preview', 300_000),
			output: large
		},
		{ name: 'unpriced Gemini model', input: gemini('gemini-2.5-pro', 100_000), output: other }
	]);
});

test('consumer list keeps the 250 heaviest consumers and flags truncation', () => {
	const eventsFor = (count: number): QuotaUsageEvent[] =>
		Array.from({ length: count }, (_, index) => {
			const i = index + 1;
			return { id: `e${i}`, session: `s${i}`, model: 'x', at, tokens: tokens(i) };
		});
	const capped = trackerQuotaUsage(eventsFor(251), at);
	const exact = trackerQuotaUsage(eventsFor(250), at);
	expect(capped.hour.consumers).toHaveLength(250);
	expect(capped.hour.consumers[0].session).toBe('s251');
	expect(capped.hour.consumers.map(({ session }) => session)).not.toContain('s1');
	expect(capped.hour.consumerListTruncated).toBe(true);
	expect(exact.hour).not.toHaveProperty('consumerListTruncated');
	record('consumer-cap', [
		{ name: '251 consumers are capped at the heaviest 250', input: eventsFor(251), output: capped },
		{ name: '250 consumers are not flagged', input: eventsFor(250), output: exact.hour }
	]);
});
