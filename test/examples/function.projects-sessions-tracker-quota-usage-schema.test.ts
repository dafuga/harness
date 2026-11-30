import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerFleetQuotaUsage,
	trackerQuotaUsageSchema
} from '../../src/utils/projects-sessions/trackerQuotaUsageSchema';

const unitId = 'function.projects-sessions-tracker-quota-usage-schema';
const symbol = 'trackerQuotaUsageSchema';
const total = { tokens: 5, weight: 0, unpricedTokens: 5 };
const empty = { models: [], consumers: [] };

function withHour(hour: unknown) {
	return { at: 0, sources: [], hour, day: empty };
}

test('a numeric reading parses and unknown keys are dropped', () => {
	const window = {
		models: [{ ...total, model: 'Gemini' }],
		consumers: [{ ...total, session: 'abc123' }]
	};
	const reading = { at: 0, sources: ['claude', 'gemini'], hour: window, day: window };
	const extra = { ...reading, note: 'free text' };
	expect(trackerQuotaUsageSchema.parse(reading)).toEqual(reading);
	expect(trackerQuotaUsageSchema.parse(extra)).toEqual(reading);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'valid-reading-strips-extra',
			evidence: 'examples-cases',
			file: 'valid-reading-strips-extra.json'
		},
		[
			{ name: 'numeric reading parses unchanged', input: reading, output: reading },
			{ name: 'unknown key is dropped', input: extra, output: reading }
		]
	);
});

test('free text in model, session or source is rejected', () => {
	const rejected = [
		withHour({ models: [{ ...total, model: 'My secret' }], consumers: [] }),
		withHour({ models: [], consumers: [{ ...total, session: 'has space' }] }),
		withHour({ models: [], consumers: [{ ...total, session: 'a', itemId: 'A-1' }] }),
		withHour({ models: [], consumers: [{ ...total, tokens: 0, session: 'a' }] }),
		withHour({ ...empty, consumerListTruncated: false }),
		{ at: 0, sources: ['other'], hour: empty, day: empty }
	];
	const outcomes = rejected.map((input) => trackerQuotaUsageSchema.safeParse(input).success);
	expect(outcomes).toEqual(rejected.map(() => false));
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-free-text',
			evidence: 'examples-cases',
			file: 'rejects-free-text.json'
		},
		rejected.map((input, index) => ({
			name: `rejected case ${index + 1}`,
			input,
			error: 'safeParse failed'
		}))
	);
});

test('the fleet list validates node names and its size', () => {
	const usage = { at: 1, sources: [], hour: empty, day: empty };
	const fleet = [{ node: 'mac-1.local', usage }];
	const entries = (count: number) =>
		Array.from({ length: count }, () => ({ node: 'mac-1', usage }));
	expect(trackerFleetQuotaUsage.parse(fleet)).toEqual(fleet);
	expect(trackerFleetQuotaUsage.safeParse([{ node: 'bad node', usage }]).success).toBe(false);
	expect(trackerFleetQuotaUsage.safeParse(entries(101)).success).toBe(false);
	expect(trackerFleetQuotaUsage.safeParse(entries(100)).success).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerFleetQuotaUsage',
			state: 'fleet-list',
			evidence: 'examples-cases',
			file: 'fleet-list.json'
		},
		[
			{ name: 'valid node parses unchanged', input: fleet, output: fleet },
			{
				name: 'node with space is rejected',
				input: [{ node: 'bad node', usage }],
				error: 'safeParse failed'
			},
			{ name: '101 entries are rejected', input: entries(101).length, error: 'safeParse failed' },
			{ name: '100 entries are accepted', input: entries(100).length, output: true }
		]
	);
});
