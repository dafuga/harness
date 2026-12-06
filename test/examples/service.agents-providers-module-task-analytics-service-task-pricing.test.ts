import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { taskApiCost } from '../../src/services/agents-providers/module-task-analytics-service/taskPricing';
import type { TaskUsage } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

const defaultUsage: TaskUsage = {
	inputTokens: 10,
	outputTokens: 1,
	cacheReadTokens: null,
	cacheWriteTokens: null,
	reportedCostUsd: null
};
const usage = (overrides: Partial<typeof defaultUsage> = {}) => ({ ...defaultUsage, ...overrides });
const meta = (state: string) => ({
	unitId: 'service.agents-providers-module-task-analytics-service-task-pricing',
	symbol: 'taskApiCost',
	evidence: 'examples-cases',
	state,
	file: `${state}.json`
});
const record = (state: string, cases: { name: string; input: unknown; output: unknown }[]) =>
	recordExampleCases(meta(state), cases);
const example = (name: string, model: string, input: unknown, output: unknown) => ({
	name,
	input: { model, usage: input },
	output
});

test('a CLI-reported cost is used as is, even for an unpriced model', () => {
	const input = usage({ reportedCostUsd: 0.5 });
	const output = taskApiCost('nope', input);
	expect(output).toEqual({
		rateCard: 'standard-global-2026-11-19',
		source: null,
		usd: 0.5,
		minimumUsd: 0.5,
		maximumUsd: 0.5,
		basis: 'cli-reported',
		note: 'CLI-reported API-equivalent cost.'
	});
	const zeroInput = usage({ reportedCostUsd: 0 });
	const zeroOutput = taskApiCost('nope', zeroInput);
	expect(zeroOutput).toMatchObject({ usd: 0, basis: 'cli-reported' });
	record('reported-cost-wins', [
		example('unknown model reported cost', 'nope', input, output),
		example('zero reported cost', 'nope', zeroInput, zeroOutput)
	]);
});

test('a negative or non-finite reported cost is ignored and tokens are priced instead', () => {
	const input = usage({ reportedCostUsd: -1 });
	const output = taskApiCost('claude-sonnet-5-5', input);
	expect(output.basis).toBe('standard-api-estimate');
	expect(output.minimumUsd).toBeCloseTo(0.000011, 9);
	expect(output.maximumUsd).toBeCloseTo(0.00005, 9);
	expect(output.usd).toBeNull();
	const nonFiniteOutput = taskApiCost('claude-sonnet-5-5', usage({ reportedCostUsd: Number.NaN }));
	expect(nonFiniteOutput.basis).toBe('standard-api-estimate');
	record('invalid-reported-cost-falls-back-to-estimate', [
		example('negative cost', 'claude-sonnet-5-5', input, output),
		example('non-finite cost', 'claude-sonnet-5-5', usage(), nonFiniteOutput)
	]);
});

test('an unpriced model with no reported cost is unavailable', () => {
	const output = taskApiCost('nope');
	const explicitInput = usage();
	const explicitOutput = taskApiCost('nope', explicitInput);
	const expected = {
		rateCard: 'standard-global-2026-11-19',
		source: null,
		usd: null,
		minimumUsd: null,
		maximumUsd: null,
		basis: 'unavailable',
		note: 'No verified price for this model.'
	};
	expect(output).toEqual(expected);
	expect(explicitOutput).toEqual(expected);
	record('unknown-model-without-cost-is-unavailable', [
		{ name: 'omitted usage', input: { model: 'nope' }, output },
		example('null reported cost', 'nope', explicitInput, explicitOutput)
	]);
});

test('a priced model without input or output totals is unavailable as incomplete', () => {
	const output = taskApiCost('claude-sonnet-5-5');
	const input = usage({ inputTokens: 1000000, outputTokens: null });
	const explicitOutput = taskApiCost('claude-sonnet-5-5', input);
	const expected = {
		rateCard: 'standard-global-2026-11-19',
		source: 'https://platform.claude.com/docs/en/about-claude/pricing',
		usd: null,
		minimumUsd: null,
		maximumUsd: null,
		basis: 'unavailable',
		note: 'Incomplete token usage.'
	};
	expect(output).toEqual(expected);
	expect(explicitOutput).toEqual(expected);
	record('missing-token-totals-are-incomplete', [
		{ name: 'omitted usage', input: { model: 'claude-sonnet-5-5' }, output },
		example('missing output', 'claude-sonnet-5-5', input, explicitOutput)
	]);
});

test('cache tokens larger than input, negative or fractional counts are unavailable as inconsistent', () => {
	const inputs = [
		usage({ cacheReadTokens: 8, cacheWriteTokens: 8 }),
		usage({ outputTokens: 1.5 }),
		usage({ inputTokens: -1 }),
		{ ...usage(), cacheWriteTokens: 2, cacheWriteLongTokens: 3 }
	];
	const outputs = inputs.map((input) => taskApiCost('claude-sonnet-5-5', input));
	for (const output of outputs)
		expect(output).toMatchObject({
			basis: 'unavailable',
			usd: null,
			minimumUsd: null,
			maximumUsd: null,
			note: 'Inconsistent token usage.'
		});
	record(
		'inconsistent-counts-are-unavailable',
		inputs.map((input, index) =>
			example(`inconsistent counters ${index + 1}`, 'claude-sonnet-5-5', input, outputs[index])
		)
	);
});

test('when no cache is used the estimate is exact and usd equals the range', () => {
	const input = usage({
		inputTokens: 1000000,
		outputTokens: 1000000,
		cacheReadTokens: 0,
		cacheWriteTokens: 0
	});
	const output = taskApiCost('claude-sonnet-5-5', input);
	expect(output).toEqual({
		rateCard: 'standard-global-2026-11-19',
		source: 'https://platform.claude.com/docs/en/about-claude/pricing',
		usd: 12,
		minimumUsd: 12,
		maximumUsd: 12,
		basis: 'standard-api-estimate',
		note: 'Standard global token rates. Ranges reflect unknown cache and request context tiers.'
	});
	record('known-cache-split-gives-exact-estimate', [
		example('uncached Sonnet tokens', 'claude-sonnet-5-5', input, output)
	]);
});

test('when the cache split is unknown the estimate is a minimum-maximum range with no single usd', () => {
	const sonnetInput = usage({ inputTokens: 1000000, outputTokens: 1000000 });
	const sonnet = taskApiCost('claude-sonnet-5-5', sonnetInput);
	expect(sonnet).toMatchObject({ usd: null, basis: 'standard-api-estimate' });
	expect(sonnet.minimumUsd).toBeCloseTo(10.1, 6);
	expect(sonnet.maximumUsd).toBeCloseTo(14, 6);
	const gptInput = usage({ inputTokens: 1000000, outputTokens: 500000 });
	const gpt = taskApiCost('gpt-6.1-sol', gptInput);
	expect(gpt).toMatchObject({
		usd: null,
		basis: 'standard-api-estimate',
		source: 'https://developers.openai.com/api/docs/pricing'
	});
	expect(gpt.minimumUsd).toBeCloseTo(5.1, 6);
	expect(gpt.maximumUsd).toBeCloseTo(17.5, 6);
	record('unknown-cache-split-gives-a-range', [
		example('Sonnet cache range', 'claude-sonnet-5-5', sonnetInput, sonnet),
		example('GPT long-context range', 'gpt-6.1-sol', gptInput, gpt)
	]);
});

test('Haiku input above 100000 tokens uses the long tier for the upper bound', () => {
	const input = usage({
		inputTokens: 200000,
		outputTokens: 1000000,
		cacheReadTokens: 100000,
		cacheWriteTokens: 50000
	});
	const output = taskApiCost('claude-haiku-5-5', input);
	expect(output.usd).toBeNull();
	expect(output.minimumUsd).toBeCloseTo(0.51225, 6);
	expect(output.maximumUsd).toBeCloseTo(2.58, 6);
	const smallInput = usage({
		inputTokens: 100,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0
	});
	const small = taskApiCost('claude-haiku-5-5', smallInput);
	expect(small.usd).toBeCloseTo(0.00001, 9);
	expect(small.minimumUsd).toBe(small.maximumUsd);
	record('long-context-threshold-raises-upper-bound', [
		example('Haiku above threshold', 'claude-haiku-5-5', input, output),
		example('Haiku below threshold', 'claude-haiku-5-5', smallInput, small)
	]);
});
