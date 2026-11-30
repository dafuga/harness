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

function reading(hour: unknown, sources: unknown[] = []) {
	return { at: 0, sources, hour, day: empty };
}

const usage = { at: 1, sources: [], hour: empty, day: empty };

test('a numeric reading parses and unknown keys are dropped', () => {
	const window = {
		models: [{ ...total, model: 'Gemini' }],
		consumers: [{ ...total, session: 'abc123' }]
	};
	const valid = { at: 0, sources: ['claude', 'gemini'], hour: window, day: window };
	expect(trackerQuotaUsageSchema.parse(valid)).toEqual(valid);
	expect(trackerQuotaUsageSchema.parse({ ...valid, note: 'free text' })).toEqual(valid);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'valid-reading-strips-extra',
			evidence: 'examples-cases',
			file: 'valid-reading-strips-extra.json'
		},
		[
			{ name: 'numeric reading parses unchanged', input: valid, output: valid },
			{
				name: 'unknown top-level key is stripped',
				input: { ...valid, note: 'free text' },
				output: valid
			}
		]
	);
});

test('free text in model, session or source is rejected', () => {
	const rejected = [
		{
			name: 'model outside the enum is rejected',
			input: reading({ models: [{ ...total, model: 'My secret' }], consumers: [] })
		},
		{
			name: 'session with a space is rejected',
			input: reading({ models: [], consumers: [{ ...total, session: 'has space' }] })
		},
		{
			name: 'itemId in the session pattern is rejected',
			input: reading({ models: [], consumers: [{ ...total, session: 'a', itemId: 'A-1' }] })
		},
		{
			name: 'zero token count is rejected',
			input: reading({ models: [], consumers: [{ ...total, tokens: 0, session: 'a' }] })
		},
		{
			name: 'truncation flag false is rejected',
			input: reading({ ...empty, consumerListTruncated: false })
		},
		{ name: 'source outside the enum is rejected', input: reading(empty, ['other']) }
	];
	for (const { input } of rejected) {
		expect(trackerQuotaUsageSchema.safeParse(input).success).toBe(false);
	}
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-free-text',
			evidence: 'examples-cases',
			file: 'rejects-free-text.json'
		},
		rejected.map(({ name, input }) => ({ name, input, error: 'rejected by schema' }))
	);
});

test('the fleet list validates node names and its size', () => {
	const list = [{ node: 'mac-1.local', usage }];
	const oversize = Array.from({ length: 101 }, () => ({ node: 'mac-1.local', usage }));
	const maximal = Array.from({ length: 100 }, () => ({ node: 'mac-1.local', usage }));
	expect(trackerFleetQuotaUsage.parse(list)).toEqual(list);
	expect(trackerFleetQuotaUsage.safeParse([{ node: 'bad node', usage }]).success).toBe(false);
	expect(trackerFleetQuotaUsage.safeParse(oversize).success).toBe(false);
	expect(trackerFleetQuotaUsage.safeParse(maximal).success).toBe(true);
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerFleetQuotaUsage',
			state: 'fleet-list',
			evidence: 'examples-cases',
			file: 'fleet-list.json'
		},
		[
			{ name: 'valid node name parses unchanged', input: list, output: list },
			{
				name: 'node name with a space is rejected',
				input: [{ node: 'bad node', usage }],
				error: 'rejected by schema'
			},
			{
				name: 'list of 101 entries is rejected',
				input: oversize,
				error: 'rejected by schema'
			},
			{ name: 'list of 100 entries is accepted', input: maximal, output: true }
		]
	);
});
