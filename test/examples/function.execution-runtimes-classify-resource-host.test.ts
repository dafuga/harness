import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { classifyResourceHost } from '../../src/services/execution-runtimes/resource-placement/classifyResourceHost';
import { defaultResourcePlacementPolicy } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type { ResourceHost } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type { ResourceSnapshot } from '../../src/core/execution-runtimes/resourceTypes';

const now = 1_000_000;
const baseSnapshot: ResourceSnapshot = {
	status: 'available',
	sampledAt: now,
	logicalCores: 8,
	usableCores: 8,
	cpuUsedPercent: 25,
	cpuAvailableCores: 6,
	memoryTotalBytes: 32 * 2 ** 30,
	memoryAvailableBytes: 16 * 2 ** 30,
	memoryPressure: 'normal'
};

function host(snapshot: ResourceSnapshot | null): ResourceHost {
	return {
		node: 'mac',
		role: 'primary',
		workload: { agentSessions: 0, heavyGroups: 0 },
		runner: null,
		snapshot
	};
}

const metadata = {
	unitId: 'function.execution-runtimes-classify-resource-host',
	symbol: 'classifyResourceHost',
	evidence: 'examples-cases'
};

test('Classifies a fresh healthy sample as ok', () => {
	const input = { host: host(baseSnapshot), policy: defaultResourcePlacementPolicy, now };
	const output = classifyResourceHost(input.host, input.policy, input.now);
	expect(output).toEqual({ status: 'ok', reasons: [], ageMs: 0 });
	recordExampleCases(
		{
			...metadata,
			state: 'classifies-a-fresh-healthy-sample-as-ok',
			file: 'classifies-a-fresh-healthy-sample-as-ok.json'
		},
		[{ name: 'fresh healthy primary', input, output }]
	);
});

test('Marks a missing or stale sample offline', () => {
	const missingInput = { host: host(null), policy: defaultResourcePlacementPolicy, now };
	const missingOutput = classifyResourceHost(
		missingInput.host,
		missingInput.policy,
		missingInput.now
	);
	expect(missingOutput).toEqual({
		status: 'offline',
		reasons: ['never reported a sample'],
		ageMs: null
	});
	const stale = { ...baseSnapshot, sampledAt: now - 600_000 };
	const staleInput = { host: host(stale), policy: defaultResourcePlacementPolicy, now };
	const staleOutput = classifyResourceHost(staleInput.host, staleInput.policy, staleInput.now);
	expect(staleOutput).toEqual({
		status: 'offline',
		reasons: ['no sample for 10 min'],
		ageMs: 600_000
	});
	const stopped: ResourceSnapshot = {
		...baseSnapshot,
		status: 'unavailable',
		reason: 'agent stopped'
	};
	const stoppedInput = { host: host(stopped), policy: defaultResourcePlacementPolicy, now };
	const stoppedOutput = classifyResourceHost(
		stoppedInput.host,
		stoppedInput.policy,
		stoppedInput.now
	);
	expect(stoppedOutput).toEqual({ status: 'offline', reasons: ['agent stopped'], ageMs: 0 });
	recordExampleCases(
		{
			...metadata,
			state: 'marks-a-missing-or-stale-sample-offline',
			file: 'marks-a-missing-or-stale-sample-offline.json'
		},
		[
			{ name: 'never reported', input: missingInput, output: missingOutput },
			{ name: 'sample older than stale limit', input: staleInput, output: staleOutput },
			{ name: 'agent stopped', input: stoppedInput, output: stoppedOutput }
		]
	);
});

test('Marks low idle cores busy', () => {
	const snapshot = { ...baseSnapshot, cpuAvailableCores: 1, cpuUsedPercent: 87.5 };
	const input = { host: host(snapshot), policy: defaultResourcePlacementPolicy, now };
	const output = classifyResourceHost(input.host, input.policy, input.now);
	expect(output).toEqual({ status: 'busy', reasons: ['7 of 8 cores busy'], ageMs: 0 });
	recordExampleCases(
		{ ...metadata, state: 'marks-low-idle-cores-busy', file: 'marks-low-idle-cores-busy.json' },
		[{ name: 'one idle core', input, output }]
	);
});

test('Marks critical memory pressure overloaded', () => {
	const snapshot: ResourceSnapshot = { ...baseSnapshot, memoryPressure: 'critical' };
	const input = { host: host(snapshot), policy: defaultResourcePlacementPolicy, now };
	const output = classifyResourceHost(input.host, input.policy, input.now);
	expect(output).toEqual({
		status: 'overloaded',
		reasons: ['Memory pressure is critical'],
		ageMs: 0
	});
	recordExampleCases(
		{
			...metadata,
			state: 'marks-critical-memory-pressure-overloaded',
			file: 'marks-critical-memory-pressure-overloaded.json'
		},
		[{ name: 'critical memory pressure', input, output }]
	);
});
