import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerMachineSample,
	trackerRunnerSample
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerFleetSampleSchema';

const UNIT = 'service.projects-sessions-tracker-native-runtime-service-tracker-fleet-sample-schema';
const SYMBOL = 'trackerMachineSample';

const base = { node: 'node-a', at: '2026-01-01T00:00:00Z', runner: {} };

function record(
	state: string,
	cases: Array<{ name: string; input: unknown; output?: unknown; error?: unknown }>
) {
	recordExampleCases(
		{ unitId: UNIT, symbol: SYMBOL, state, evidence: 'examples-cases', file: `${state}.json` },
		cases.map((entry) =>
			'error' in entry && entry.error !== undefined
				? { name: entry.name, input: entry.input, error: entry.error }
				: { name: entry.name, input: entry.input, output: entry.output ?? null }
		)
	);
}

test('minimal sample parses and unknown keys are stripped', () => {
	const input = { ...base, extra: 1, runner: { other: 2 } };
	const parsed = trackerMachineSample.parse(input);
	expect(parsed).toEqual(base);
	record('minimal', [{ name: 'unknown keys stripped', input, output: base }]);
});

test('malformed optional reports are dropped without rejecting the sample', () => {
	const input = {
		...base,
		host_work: 'bad',
		quota_usage: { at: -1 },
		resources: { at: 'x' }
	};
	const parsed = trackerMachineSample.parse(input);
	expect(parsed.host_work).toBeUndefined();
	expect(parsed.quota_usage).toBeUndefined();
	expect(parsed.resources).toBeUndefined();
	expect(parsed.node).toBe('node-a');
	record('bad-optional-parts-dropped', [
		{
			name: 'malformed optional parts dropped',
			input,
			output: { node: 'node-a', host_work: undefined, quota_usage: undefined, resources: undefined }
		}
	]);
});

test('node, time and runner are required and bounded', () => {
	const cases = [
		{ name: 'empty node', input: { ...base, node: '' } },
		{ name: 'node over 128 chars', input: { ...base, node: 'a'.repeat(129) } },
		{ name: 'non-iso time', input: { ...base, at: 'yesterday' } },
		{ name: 'missing runner', input: { node: base.node, at: base.at } }
	];
	for (const { input } of cases) {
		expect(trackerMachineSample.safeParse(input).success).toBe(false);
	}
	record(
		'required-fields',
		cases.map(({ name, input }) => ({ name, input, error: 'rejected' }))
	);
});

test('runner numbers are range checked', () => {
	const valid = {
		capacity: { freeSlots: 500, projects: { p: { freeGB: 0, freePct: 100 } } },
		enabled: null,
		active: 0,
		waiting: { a: 'b' }
	};
	expect(trackerRunnerSample.safeParse(valid).success).toBe(true);
	const invalid = [
		{ active: -1 },
		{ capacity: { freeSlots: 501, projects: {} } },
		{ capacity: { freeSlots: 1, projects: { p: { freeGB: 1, freePct: 101 } } } }
	];
	for (const input of invalid) {
		expect(trackerRunnerSample.safeParse(input).success).toBe(false);
	}
	record('runner-bounds', [
		{ name: 'valid runner bounds', input: valid, output: valid },
		...invalid.map((input, i) => ({ name: `invalid runner ${i + 1}`, input, error: 'rejected' }))
	]);
});

test('an invalid runner rejects the whole sample', () => {
	const input = { ...base, runner: { active: 1.5 } };
	expect(trackerMachineSample.safeParse(input).success).toBe(false);
	record('bad-runner-rejects-sample', [
		{ name: 'fractional active rejects sample', input, error: 'rejected' }
	]);
});
