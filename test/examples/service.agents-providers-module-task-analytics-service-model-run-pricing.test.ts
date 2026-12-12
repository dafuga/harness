import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	estimateApiCost,
	RATE_CARD
} from '../../src/services/agents-providers/module-task-analytics-service/modelRunPricing';

const unitId = 'service.agents-providers-module-task-analytics-service-model-run-pricing';
const sourceClaude = 'https://platform.claude.com/docs/en/about-claude/pricing';
const sourceOpenAI = 'https://developers.openai.com/api/docs/pricing';
const usage = (over: Record<string, number | null>) => ({
	inputTokens: null,
	outputTokens: null,
	cacheReadTokens: null,
	cacheWriteTokens: null,
	reportedCostUsd: null,
	...over
});
const tokens = (inputTokens: number, outputTokens: number, cached: number, writes = 0) =>
	usage({ inputTokens, outputTokens, cacheReadTokens: cached, cacheWriteTokens: writes });
function record(state: string, input: unknown, output: unknown, symbol = 'estimateApiCost') {
	recordExampleCases({ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` }, [
		{ name: state, input, output }
	]);
}
const unavailable = (source: string | null, note: string) => ({
	rateCard: RATE_CARD,
	source,
	usd: null,
	minimumUsd: null,
	maximumUsd: null,
	basis: 'unavailable',
	note
});
const reported = (source: string | null, usd: number) => ({
	rateCard: RATE_CARD,
	source,
	usd,
	minimumUsd: usd,
	maximumUsd: usd,
	basis: 'cli-reported',
	note: 'CLI-reported API-equivalent cost.'
});
test('Names the price card the estimates come from', () => {
	const output = estimateApiCost('claude-sonnet-5-5');
	expect(RATE_CARD).toBe('standard-global-2026-11-19');
	expect(output.rateCard).toBe(RATE_CARD);
	record('exports-the-rate-card-version', { model: 'claude-sonnet-5-5' }, output);
	record('exports-the-rate-card-version', {}, RATE_CARD, 'RATE_CARD');
});
test('Uses the cost the CLI reported, as an exact value', () => {
	const inputs = [
		{
			model: 'claude-sonnet-5-5',
			usage: usage({ reportedCostUsd: 0.42, inputTokens: 1000, outputTokens: 10 })
		},
		{ model: 'gpt-9', usage: usage({ reportedCostUsd: 1.5 }) },
		{ model: 'claude-sonnet-5-5', usage: usage({ reportedCostUsd: 0 }) }
	];
	const outputs = inputs.map(({ model, usage: counts }) => estimateApiCost(model, counts));
	expect(outputs[0]).toEqual(reported(sourceClaude, 0.42));
	expect(outputs[1]).toEqual(reported(null, 1.5));
	expect(outputs[2].usd).toBeCloseTo(0, 9);
	expect(outputs[2].basis).toBe('cli-reported');
	record('cli-reported-cost-wins-over-token-rates', inputs, outputs);
});
test('Falls back to token rates when the reported cost is negative or not finite', () => {
	const values = [-1, Number.NaN];
	const outputs = values.map((reportedCostUsd) =>
		estimateApiCost(
			'claude-sonnet-5-5',
			usage({ reportedCostUsd, inputTokens: 100, outputTokens: 5 })
		)
	);
	for (const output of outputs) {
		expect(output.basis).toBe('standard-api-estimate');
		expect(output.usd).toBeNull();
		expect(output.minimumUsd).toBeCloseTo(0.00006, 9);
		expect(output.maximumUsd).toBeCloseTo(0.00045, 9);
	}
	record(
		'ignores-an-invalid-reported-cost',
		values.map((reportedCostUsd) => ({
			model: 'claude-sonnet-5-5',
			usage: {
				...usage({ reportedCostUsd, inputTokens: 100, outputTokens: 5 }),
				reportedCostUsd: Number.isNaN(reportedCostUsd) ? 'NaN' : reportedCostUsd
			}
		})),
		outputs
	);
});
test('Gives one exact dollar value when every cache count is reported', () => {
	const inputs = [
		{
			model: 'claude-sonnet-5-5',
			usage: usage({
				inputTokens: 1000000,
				outputTokens: 100000,
				cacheReadTokens: 400000,
				cacheWriteTokens: 200000,
				cacheWriteLongTokens: 50000
			})
		},
		{ model: 'claude-sonnet-5-5', usage: tokens(1000000, 100000, 0) },
		{ model: 'claude-fable-5-2', usage: tokens(1000000, 1000000, 0) }
	];
	const outputs = inputs.map(({ model, usage: counts }) => estimateApiCost(model, counts));
	expect(outputs[0]).toMatchObject({
		basis: 'standard-api-estimate',
		rateCard: RATE_CARD,
		source: sourceClaude,
		note: 'Standard global token rates. Ranges reflect unknown cache and request context tiers.'
	});
	for (const key of ['usd', 'minimumUsd', 'maximumUsd'] as const)
		expect(outputs[0][key]).toBeCloseTo(2.415, 9);
	expect(outputs[1].usd).toBeCloseTo(3, 9);
	expect(outputs[2].usd).toBeCloseTo(48, 9);
	record('prices-exactly-when-the-cache-split-is-known', inputs, outputs);
});
test('Gives a minimum and maximum with no single value when cache usage is unknown', () => {
	const input = {
		model: 'claude-sonnet-5-5',
		usage: usage({ inputTokens: 1000000, outputTokens: 100000 })
	};
	const output = estimateApiCost(input.model, input.usage);
	expect(output.usd).toBeNull();
	expect(output.minimumUsd).toBeCloseTo(1.1, 9);
	expect(output.maximumUsd).toBeCloseTo(5, 9);
	expect(output.basis).toBe('standard-api-estimate');
	record('returns-a-range-when-cache-counts-are-unknown', input, output);
});
test('Raises the upper bound when the input exceeds the model tier threshold', () => {
	const inputs = [50000, 200000].map((inputTokens) => ({
		model: 'claude-haiku-5-5',
		usage: usage({ inputTokens, outputTokens: 1000, cacheReadTokens: 0, cacheWriteTokens: 0 })
	}));
	const outputs = inputs.map(({ model, usage: counts }) => estimateApiCost(model, counts));
	for (const key of ['usd', 'minimumUsd', 'maximumUsd'] as const)
		expect(outputs[0][key]).toBeCloseTo(0.0055, 9);
	expect(outputs[1].usd).toBeNull();
	expect(outputs[1].minimumUsd).toBeCloseTo(0.0205, 9);
	expect(outputs[1].maximumUsd).toBeCloseTo(0.1025, 9);
	record('uses-the-long-context-tier-above-the-threshold', inputs, outputs);
});
test('Uses the OpenAI source and its tier rules for gpt models', () => {
	const inputs = [
		{ model: 'gpt-6.2-sol', usage: tokens(300000, 10000, 100000) },
		{ model: 'gpt-6.2-astra', usage: tokens(1000, 1000, 0) }
	];
	const outputs = inputs.map(({ model, usage: counts }) => estimateApiCost(model, counts));
	expect(outputs[0].source).toBe(sourceOpenAI);
	expect(outputs[0].usd).toBeNull();
	expect(outputs[0].minimumUsd).toBeCloseTo(0.51, 9);
	expect(outputs[0].maximumUsd).toBeCloseTo(0.97, 9);
	expect(outputs[1].usd).toBeCloseTo(0.048, 9);
	const astra = 'gpt-6.3-astra';
	for (const [counts, price] of [
		[tokens(1000, 0, 0), 0.008],
		[tokens(1000, 0, 1000), 0.0004],
		[{ ...tokens(1000, 0, 0, 1000), cacheWriteLongTokens: 0 }, 0.01],
		[{ ...tokens(1000, 0, 0, 1000), cacheWriteLongTokens: 1000 }, 0.02],
		[tokens(0, 1000, 0), 0.04]
	] as const) {
		expect(estimateApiCost(astra, counts)).toMatchObject({ source: sourceOpenAI, usd: price });
	}
	record('prices-openai-models-with-the-openai-source', inputs, outputs);
});
test('Returns unavailable with a reason when no price or no token totals exist', () => {
	const inputs = [
		{ model: 'gpt-9', usage: usage({ inputTokens: 1, outputTokens: 1 }) },
		{ model: 'claude-sonnet-5-5', usage: undefined },
		{ model: 'claude-sonnet-5-5', usage: usage({ inputTokens: null, outputTokens: 5 }) },
		{ model: 'gpt-9', usage: undefined }
	];
	const outputs = inputs.map(({ model, usage: counts }) => estimateApiCost(model, counts));
	expect(outputs[0]).toEqual(unavailable(null, 'No verified price for this model.'));
	for (const output of [outputs[1], outputs[2]])
		expect(output).toEqual(unavailable(sourceClaude, 'Incomplete token usage.'));
	expect(outputs[3].note).toBe('No verified price for this model.');
	record('marks-unknown-models-and-incomplete-usage-unavailable', inputs, outputs);
});
test('Returns unavailable when counts are negative, fractional or cache exceeds input', () => {
	const inputs = [
		usage({ inputTokens: 100, outputTokens: -1 }),
		usage({ inputTokens: 100.5, outputTokens: 1 }),
		usage({ inputTokens: 100, outputTokens: 5, cacheReadTokens: 80, cacheWriteTokens: 40 }),
		usage({ inputTokens: 100, outputTokens: 5, cacheWriteTokens: 10, cacheWriteLongTokens: 20 }),
		usage({ inputTokens: 100, outputTokens: 5, cacheWriteLongTokens: 5 })
	];
	const outputs = inputs.map((counts) => estimateApiCost('claude-sonnet-5-5', counts));
	for (const output of outputs)
		expect(output).toEqual(unavailable(sourceClaude, 'Inconsistent token usage.'));
	record(
		'rejects-inconsistent-token-counts',
		inputs.map((counts) => ({ model: 'claude-sonnet-5-5', usage: counts })),
		outputs
	);
});
