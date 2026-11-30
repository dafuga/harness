import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	hubTelemetryTick,
	recordingFleetStore
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerFleetTelemetry';

const unitId = 'service.projects-sessions-tracker-native-runtime-service-tracker-fleet-telemetry';
const start = 1780000000000;
const signal = new AbortController().signal;

type Cases = Parameters<typeof recordExampleCases>[1];

function record(symbol: string, state: string, cases: Cases) {
	return recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

function makeFleet() {
	return { record: vi.fn(), latestSamples: vi.fn(() => []) };
}

function makeMachines(overrides: Record<string, unknown> = {}) {
	return {
		sampleLocal: vi.fn(async () => ({ cores: 10 })),
		localHostWork: vi.fn(() => []),
		rows: vi.fn(() => []),
		...overrides
	};
}

function makeRuns() {
	return {
		activeLocal: vi.fn(() => [{ state: 'running' }, { state: 'queued' }, { state: 'verifying' }])
	};
}

function hubOptions(now: () => number = () => start, extra: Record<string, unknown> = {}) {
	return { node: 'hub-1', role: 'hub', machineSampler: {}, now, ...extra };
}

async function recordOnce(scheduler?: unknown) {
	const fleet = makeFleet();
	const tick = hubTelemetryTick({
		fleet,
		machines: makeMachines(),
		runs: makeRuns(),
		scheduler,
		options: hubOptions()
	} as never);
	await tick?.(signal);
	return fleet.record.mock.calls[0]?.[0];
}

test('no sampler means no tick', () => {
	const tick = hubTelemetryTick({
		fleet: makeFleet(),
		machines: makeMachines(),
		runs: { activeLocal: vi.fn(() => []) },
		options: { node: 'hub', role: 'hub' }
	} as never);
	expect(tick).toBeUndefined();
	record('hubTelemetryTick', 'no-sampler-means-no-tick', [
		{ name: 'no sampler returns undefined', input: { node: 'hub' }, output: tick }
	]);
});

test('tick records the hub node, runner and resources', async () => {
	const withScheduler = await recordOnce({ runnerStatus: () => ({ enabled: true }) });
	const withoutScheduler = await recordOnce(undefined);
	expect(withScheduler).toEqual({
		node: 'hub-1',
		at: new Date(start).toISOString(),
		runner: { enabled: true, active: 2 },
		host_work: [],
		resources: { cores: 10 }
	});
	expect(withoutScheduler.runner).toEqual({ enabled: false, active: 2 });
	record('hubTelemetryTick', 'tick-records-the-hub-sample', [
		{ name: 'scheduler reports runner', input: 'scheduler enabled', output: withScheduler },
		{ name: 'no scheduler disables runner', input: 'no scheduler', output: withoutScheduler }
	]);
});

test('a second tick within 60 seconds does nothing', async () => {
	let t = start;
	const fleet = makeFleet();
	const tick = hubTelemetryTick({
		fleet,
		machines: makeMachines(),
		runs: makeRuns(),
		options: hubOptions(() => t)
	} as never);
	await tick?.(signal);
	await tick?.(signal);
	expect(fleet.record).toHaveBeenCalledTimes(1);
	t += 59_999;
	await tick?.(signal);
	expect(fleet.record).toHaveBeenCalledTimes(1);
	t += 1;
	await tick?.(signal);
	expect(fleet.record).toHaveBeenCalledTimes(2);
	record('hubTelemetryTick', 'tick-is-throttled-to-once-a-minute', [
		{ name: 'calls at 0 and 59999 ms', input: [0, 59_999], output: 1 },
		{ name: 'call at 60000 ms records', input: 60_000, output: 2 }
	]);
});

test('a rejected local sample is recorded as undefined resources', async () => {
	const fleet = makeFleet();
	const machines = makeMachines({
		sampleLocal: vi.fn(async () => {
			throw new Error('boom');
		})
	});
	const tick = hubTelemetryTick({
		fleet,
		machines,
		runs: makeRuns(),
		options: hubOptions()
	} as never);
	await tick?.(signal);
	expect(fleet.record).toHaveBeenCalledTimes(1);
	const sample = fleet.record.mock.calls[0]?.[0];
	expect(sample.resources).toBeUndefined();
	expect(sample.node).toBe('hub-1');
	record('hubTelemetryTick', 'sampler-failure-still-records', [
		{
			name: 'rejected sample still records',
			input: 'sampleLocal throws',
			output: { node: sample.node, resources: sample.resources }
		}
	]);
});

test('an aborted signal throws and records nothing', async () => {
	const fleet = makeFleet();
	const tick = hubTelemetryTick({
		fleet,
		machines: makeMachines({ sampleLocal: vi.fn(async () => ({})) }),
		runs: makeRuns(),
		options: hubOptions()
	} as never);
	const controller = new AbortController();
	controller.abort(new Error('stop'));
	await expect(tick?.(controller.signal)).rejects.toThrow('stop');
	expect(fleet.record).not.toHaveBeenCalled();
	record('hubTelemetryTick', 'aborted-signal-stops-before-recording', [
		{ name: 'aborted signal rejects', input: 'abort(stop)', error: 'stop' }
	]);
});

test('peers are checked for overload only when the watchdog covers Chief of Staff', async () => {
	const covered = makeMachines();
	const coveredTick = hubTelemetryTick({
		fleet: makeFleet(),
		machines: covered,
		runs: makeRuns(),
		options: hubOptions(() => start, { hostEffects: { watchdog: { chiefOfStaff: true } } })
	} as never);
	await coveredTick?.(signal);
	const uncovered = makeMachines();
	const uncoveredTick = hubTelemetryTick({
		fleet: makeFleet(),
		machines: uncovered,
		runs: makeRuns(),
		options: hubOptions()
	} as never);
	await uncoveredTick?.(signal);
	expect(covered.rows).toHaveBeenCalledTimes(1);
	expect(uncovered.rows).not.toHaveBeenCalled();
	record('hubTelemetryTick', 'overload-check-only-when-chief-of-staff-watchdog-is-on', [
		{ name: 'watchdog covers chief of staff', input: 'chiefOfStaff true', output: 1 },
		{ name: 'no hostEffects skips overload check', input: 'hostEffects undefined', output: 0 }
	]);
});

test('recordingFleetStore records into the fleet and ingests the sample', () => {
	const fleet = { record: vi.fn(), latestSamples: vi.fn(() => ['s1']) };
	const machines = { ingest: vi.fn() };
	const store = recordingFleetStore(fleet, machines as never);
	const sample = { node: 'peer', at: 'x' };
	store.record(sample);
	expect(fleet.record).toHaveBeenCalledWith(sample);
	expect(machines.ingest).toHaveBeenCalledWith([sample]);
	expect(store.latestSamples()).toEqual(['s1']);
	record('recordingFleetStore', 'recording-store-forwards-and-ingests', [
		{ name: 'forwards and ingests sample', input: sample, output: store.latestSamples() }
	]);
});
