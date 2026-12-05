import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	trackerMachineSample,
	trackerRunnerSample
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerFleetSampleSchema';

const unitId =
	'service.projects-sessions-tracker-native-runtime-service-tracker-fleet-sample-schema';
const symbol = 'trackerMachineSample';
const base = { node: 'node-a', at: '2026-01-01T00:00:00Z', runner: {} };

test('minimal sample parses and unknown keys are stripped', () => {
	const input = { ...base, extra: 1, runner: { other: 2 } };
	const output = trackerMachineSample.parse(input);
	expect(output).toEqual(base);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'minimal',
			evidence: 'examples-cases',
			file: 'minimal.json'
		},
		[{ name: 'unknown keys are stripped from sample and runner', input, output }]
	);
});

test('malformed optional reports are dropped without rejecting the sample', () => {
	const input = { ...base, host_work: 'bad', quota_usage: { at: -1 }, resources: { at: 'x' } };
	const output = trackerMachineSample.parse(input);
	expect(output.host_work).toBeUndefined();
	expect(output.quota_usage).toBeUndefined();
	expect(output.resources).toBeUndefined();
	expect(output.node).toBe('node-a');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'bad-optional-parts-dropped',
			evidence: 'examples-cases',
			file: 'bad-optional-parts-dropped.json'
		},
		[{ name: 'malformed optional reports parse to undefined', input, output }]
	);
});

test('node, time and runner are required and bounded', () => {
	const rejected = [
		{ name: 'empty node', input: { ...base, node: '' } },
		{ name: 'node longer than 128 characters', input: { ...base, node: 'a'.repeat(129) } },
		{ name: 'non-ISO time', input: { ...base, at: 'yesterday' } },
		{ name: 'missing runner', input: { node: 'node-a', at: '2026-01-01T00:00:00Z' } }
	];
	const cases = rejected.map(({ name, input }) => {
		const result = trackerMachineSample.safeParse(input);
		expect(result.success).toBe(false);
		return { name, input, error: 'rejected by schema' };
	});
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'required-fields',
			evidence: 'examples-cases',
			file: 'required-fields.json'
		},
		cases
	);
});

test('runner numbers are range checked', () => {
	const accepted = {
		capacity: { freeSlots: 500, projects: { p: { freeGB: 0, freePct: 100 } } },
		enabled: null,
		active: 0,
		waiting: { a: 'b' }
	};
	const rejected = [
		{ active: -1 },
		{ capacity: { freeSlots: 501, projects: {} } },
		{ capacity: { freeSlots: 1, projects: { p: { freeGB: 1, freePct: 101 } } } }
	];
	expect(trackerRunnerSample.safeParse(accepted).success).toBe(true);
	const cases = rejected.map((input) => {
		expect(trackerRunnerSample.safeParse(input).success).toBe(false);
		return { name: `rejects ${JSON.stringify(input)}`, input, error: 'rejected by schema' };
	});
	recordExampleCases(
		{
			unitId,
			symbol: 'trackerRunnerSample',
			state: 'runner-bounds',
			evidence: 'examples-cases',
			file: 'runner-bounds.json'
		},
		[{ name: 'bounded runner is accepted', input: accepted, output: accepted }, ...cases]
	);
});

test('an invalid runner rejects the whole sample', () => {
	const input = { ...base, runner: { active: 1.5 } };
	expect(trackerMachineSample.safeParse(input).success).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'bad-runner-rejects-sample',
			evidence: 'examples-cases',
			file: 'bad-runner-rejects-sample.json'
		},
		[{ name: 'non-integer active count rejects the sample', input, error: 'rejected by schema' }]
	);
});
