import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { spokeReport } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerSpokeTelemetry';
import type { TrackerMachineService } from '../../src/services/projects-sessions/TrackerMachineService';

const UNIT = 'service.projects-sessions-tracker-native-runtime-service-tracker-spoke-telemetry';
const SYMBOL = 'spokeReport';
const AT = '2026-11-26T12:00:00.000Z';

function makeMachines(sampleLocal: (signal: AbortSignal) => Promise<unknown>) {
	return { sampleLocal: vi.fn(sampleLocal) } as unknown as TrackerMachineService;
}

function makeReport() {
	return { at: AT, runner: { enabled: true, active: 1 } } as never;
}

test('merges the resource reading into the report', async () => {
	const machines = makeMachines(async () => ({ cores: 10 }));
	const report = makeReport();
	const signal = new AbortController().signal;
	const result = await spokeReport(machines, report, signal);
	expect(result).toEqual({
		at: AT,
		runner: { enabled: true, active: 1 },
		resources: { cores: 10 }
	});
	expect(machines.sampleLocal).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'merges-the-resource-reading-into-the-report',
			evidence: 'examples-cases',
			file: 'merges-the-resource-reading-into-the-report.json'
		},
		[
			{
				name: 'resource reading is added to the report',
				input: { report },
				output: { resources: { cores: 10 } }
			}
		]
	);
});

test('omits resources when no reading is available', async () => {
	const machines = makeMachines(async () => undefined);
	const report = makeReport();
	const result = await spokeReport(machines, report, new AbortController().signal);
	expect(result).toEqual(report);
	expect('resources' in (result as object)).toBe(false);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'omits-resources-when-no-reading-is-available',
			evidence: 'examples-cases',
			file: 'omits-resources-when-no-reading-is-available.json'
		},
		[{ name: 'undefined reading leaves the report unchanged', input: { report }, output: report }]
	);
});

test('a rejected sample still returns the report', async () => {
	const machines = makeMachines(async () => {
		throw new Error('sampler down');
	});
	const report = makeReport();
	const result = await spokeReport(machines, report, new AbortController().signal);
	expect(result).toEqual(report);
	expect('resources' in (result as object)).toBe(false);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'a-failing-sampler-does-not-stop-the-report',
			evidence: 'examples-cases',
			file: 'a-failing-sampler-does-not-stop-the-report.json'
		},
		[{ name: 'failing sampler still yields the report', input: { report }, output: report }]
	);
});

test('the input report object is not mutated', async () => {
	const machines = makeMachines(async () => ({ cores: 4 }));
	const report = makeReport() as { at: string; runner: unknown; resources?: unknown };
	const result = await spokeReport(machines, report as never, new AbortController().signal);
	expect(report).toEqual({ at: AT, runner: { enabled: true, active: 1 } });
	expect('resources' in report).toBe(false);
	expect(result).not.toBe(report);
	recordExampleCases(
		{
			unitId: UNIT,
			symbol: SYMBOL,
			state: 'report-fields-are-copied-not-mutated',
			evidence: 'examples-cases',
			file: 'report-fields-are-copied-not-mutated.json'
		},
		[{ name: 'input report keeps its original fields', input: { report }, output: { report } }]
	);
});
