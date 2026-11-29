import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	homeProviderReadingIsStale,
	homeProviders
} from '../../packages/reports/src/lib/projects-sessions/hub-home/homeProviderPayload';

const unitId = 'reports.module.projects-sessions-hub-home-home-provider-payload';
const now = Date.parse('2026-01-01T12:00:00.000Z');
const record = (
	state: string,
	cases: { name: string; input: unknown; output: unknown }[],
	symbol = 'homeProviderReadingIsStale'
) =>
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);

test('Treats missing invalid and future readings as stale', () => {
	const readings = [undefined, 'not-a-date', new Date(now + 1).toISOString()];
	const output = readings.map((readAt) => homeProviderReadingIsStale(readAt, now));
	expect(output).toEqual([true, true, true]);
	record('treats-missing-invalid-and-future-readings-as-stale', [
		...readings.map((readAt, index) => ({
			name: ['missing', 'invalid', 'future'][index],
			input: { readAt: readAt ?? null, isMissing: readAt === undefined, now },
			output: output[index]
		}))
	]);
});

test('Includes the one-hour boundary', () => {
	const readings = [
		new Date(now).toISOString(),
		new Date(now - 3_600_000).toISOString(),
		new Date(now - 3_600_001).toISOString()
	];
	const output = readings.map((readAt) => homeProviderReadingIsStale(readAt, now));
	expect(output).toEqual([false, false, true]);
	record('includes-the-one-hour-boundary', [
		{
			name: 'now and exact boundary are current; earlier is stale',
			input: { readings, now },
			output
		}
	]);
});

test('Allows empty data and validates quota limits', () => {
	const emptyInput = { routines: null, quota: null };
	const emptyOutput = homeProviders.safeParse(emptyInput);
	expect(emptyOutput.success).toBe(true);
	record(
		'allows-empty-data-and-validates-quota-limits',
		[
			{
				name: 'null routines and quota parse',
				input: emptyInput,
				output: { success: emptyOutput.success, data: emptyOutput.data }
			}
		],
		'homeProviders'
	);
	const quota = {
		id: 'mock-quota',
		provider: 'claude',
		plan: null,
		account: null,
		readAt: '2026-01-01T12:00:00.000Z',
		limits: [{ id: 'limit', label: 'Daily', left: 0, resetsAt: null }],
		credits: null,
		history: [],
		agents: []
	};
	const parsed = [0, 100, 101].map((left) =>
		homeProviders.shape.quota.unwrap().element.safeParse({
			...quota,
			limits: [{ ...quota.limits[0], left }]
		})
	);
	const output = parsed.map((result) =>
		result.success
			? { success: true, data: result.data }
			: { success: false, issues: result.error.issues.map(({ code, path }) => ({ code, path })) }
	);
	expect(parsed.map(({ success }) => success)).toEqual([true, true, false]);
	record(
		'allows-empty-data-and-validates-quota-limits',
		[
			{
				name: 'quota percentages accept endpoints and reject above limit',
				input: { quota, percentages: [0, 100, 101] },
				output
			}
		],
		'homeProviders'
	);
});

test('Allows only provider routines in the provider list', () => {
	const run = {
		id: 'mock-run',
		title: 'Routine',
		at: '2026-01-01T12:00:00.000Z',
		agent: null,
		machine: null,
		source: 'claude',
		recurring: true,
		paused: false
	};
	const providerResult = homeProviders.safeParse({ routines: [run], quota: null });
	const trackerResult = homeProviders.safeParse({
		routines: [{ ...run, source: 'tracker' }],
		quota: null
	});
	const providerOutput = providerResult.success ? providerResult.data : { success: false };
	const trackerOutput = trackerResult.success ? trackerResult.data : { success: false };
	expect(providerResult.success).toBe(true);
	expect(trackerResult.success).toBe(false);
	record(
		'allows-only-provider-routines-in-the-provider-list',
		[
			{
				name: 'claude routine is accepted',
				input: { routines: [run], quota: null },
				output: providerOutput
			},
			{
				name: 'tracker routine is rejected',
				input: { routines: [{ ...run, source: 'tracker' }], quota: null },
				output: trackerOutput
			}
		],
		'homeProviders'
	);
});
