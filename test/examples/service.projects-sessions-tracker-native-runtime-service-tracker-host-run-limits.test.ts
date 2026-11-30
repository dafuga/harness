import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { z } from 'zod';
import { trackerRunLimits } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostRunLimits';

const UNIT_ID = 'service.projects-sessions-tracker-native-runtime-service-tracker-host-run-limits';
const SYMBOL = 'trackerRunLimits';
const EVIDENCE = 'examples-cases';

const schema = z.object(trackerRunLimits);

function passes(input: unknown): boolean {
	return schema.safeParse(input).success;
}

test('an empty object is valid', () => {
	expect(passes({})).toBe(true);
	expect(Object.keys(trackerRunLimits)).toEqual([
		'maxRetries',
		'defaultEtaMinutes',
		'stallMinutes',
		'maxRunMinutes'
	]);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'every-limit-is-optional',
			evidence: EVIDENCE,
			file: 'every-limit-is-optional.json'
		},
		[{ name: 'empty object passes', input: {}, output: true }]
	);
});

test('maxRetries accepts integers from 0 to 10 only', () => {
	const cases = [
		{ name: 'maxRetries 0 passes', input: { maxRetries: 0 }, output: true },
		{ name: 'maxRetries 10 passes', input: { maxRetries: 10 }, output: true },
		{ name: 'maxRetries 11 fails', input: { maxRetries: 11 }, output: false },
		{ name: 'maxRetries -1 fails', input: { maxRetries: -1 }, output: false },
		{ name: 'maxRetries 1.5 fails', input: { maxRetries: 1.5 }, output: false }
	];
	for (const item of cases) {
		expect(passes(item.input), item.name).toBe(item.output);
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'max-retries-is-an-integer-from-0-to-10',
			evidence: EVIDENCE,
			file: 'max-retries-is-an-integer-from-0-to-10.json'
		},
		cases
	);
});

test('the three minute limits share one bound of 1 to 10080 integers', () => {
	const keys = ['defaultEtaMinutes', 'stallMinutes', 'maxRunMinutes'] as const;
	const cases = keys.flatMap((key) => [
		{ name: `${key} 1 passes`, input: { [key]: 1 }, output: true },
		{ name: `${key} 10080 passes`, input: { [key]: 10_080 }, output: true },
		{ name: `${key} 0 fails`, input: { [key]: 0 }, output: false },
		{ name: `${key} 10081 fails`, input: { [key]: 10_081 }, output: false },
		{ name: `${key} 2.5 fails`, input: { [key]: 2.5 }, output: false }
	]);
	for (const item of cases) {
		expect(passes(item.input), item.name).toBe(item.output);
	}
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'minute-limits-are-positive-integers-up-to-one-week',
			evidence: EVIDENCE,
			file: 'minute-limits-are-positive-integers-up-to-one-week.json'
		},
		cases
	);
});

test('unset limits stay undefined in parsed output', () => {
	expect(z.object(trackerRunLimits).parse({ maxRetries: 2 })).toEqual({ maxRetries: 2 });
	const strict = z.strictObject(trackerRunLimits).safeParse({ other: 1 });
	expect(strict.success).toBe(false);
	recordExampleCases(
		{
			unitId: UNIT_ID,
			symbol: SYMBOL,
			state: 'unset-limits-stay-undefined',
			evidence: EVIDENCE,
			file: 'unset-limits-stay-undefined.json'
		},
		[
			{ name: 'parse keeps only set limits', input: { maxRetries: 2 }, output: { maxRetries: 2 } },
			{ name: 'strict object rejects unknown keys', input: { other: 1 }, output: false }
		]
	);
});
