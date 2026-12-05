import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { admitResourceHost } from '../../src/services/execution-runtimes/resource-placement/admitResourceHost';
import type {
	ResourceCandidate,
	ResourceHost,
	ResourceReservation,
	ResourceWork
} from '../../src/core/execution-runtimes/resourcePlacementTypes';

const snapshot = {
	status: 'available',
	sampledAt: 1,
	logicalCores: 8,
	usableCores: 8,
	cpuUsedPercent: 0,
	cpuAvailableCores: 8,
	memoryTotalBytes: 16_000_000_000,
	memoryAvailableBytes: 12_000_000_000,
	memoryPressure: 'normal'
} as const;

const runner = {
	enabled: true,
	maxConcurrent: 3,
	activeSessions: 1,
	otherActiveSessions: 0,
	diskHold: null,
	quotaHolds: {},
	codexPaused: false,
	projects: ['Harness'],
	repoPaths: [],
	homeProjects: [],
	otherMax: null,
	otherCores: null,
	otherCpuPercent: 0,
	otherLoadLimitCores: null
};

const host: ResourceHost = {
	node: 'mac',
	role: 'primary',
	snapshot,
	workload: { agentSessions: 0, heavyGroups: 0 },
	runner
};

const work: ResourceWork = {
	kind: 'codex',
	request: { cpus: 1, memoryMiB: 2048 },
	project: 'harness',
	cli: 'codex',
	repo: null,
	heavy: false,
	light: false,
	due: false,
	requestedNode: null
};

const candidate: ResourceCandidate = {
	node: 'mac',
	fits: true,
	score: 50,
	role: 'primary',
	status: 'ok',
	reasons: []
};

test('Admits an enabled host with a known project and free capacity', () => {
	const result = admitResourceHost(host, work, candidate, []);
	expect(result).toBeNull();
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-admit-resource-host',
			symbol: 'admitResourceHost',
			state: 'admits-an-enabled-host-with-a-known-project-and-free-capacity',
			evidence: 'examples-cases',
			file: 'admits-an-enabled-host-with-a-known-project-and-free-capacity.json'
		},
		[
			{
				name: 'known project matches without case sensitivity',
				input: { host, work, candidate, reservations: [] },
				output: result
			}
		]
	);
});

test('Holds work when running plus reserved sessions reach the cap', () => {
	const reservations: ResourceReservation[] = [
		{ node: 'mac', project: 'a' },
		{ node: 'mac', project: 'b' },
		{ node: 'mb2', project: 'c' }
	];
	const result = admitResourceHost(host, work, candidate, reservations);
	expect(result).toBe('3/3 sessions running or reserved');
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-admit-resource-host',
			symbol: 'admitResourceHost',
			state: 'holds-work-when-running-plus-reserved-sessions-reach-the-cap',
			evidence: 'examples-cases',
			file: 'holds-work-when-running-plus-reserved-sessions-reach-the-cap.json'
		},
		[
			{
				name: 'only reservations for this computer count toward capacity',
				input: { host, work, candidate, reservations },
				output: result
			}
		]
	);
});

test('Explains a disabled or missing launcher', () => {
	const missingHost = { ...host, runner: null, snapshot: null };
	const missing = admitResourceHost(missingHost, work, candidate, []);
	expect(missing).toBe('no fresh machine sample');
	const disabledHost = { ...host, runner: { ...runner, enabled: false } };
	const disabled = admitResourceHost(disabledHost, work, candidate, []);
	expect(disabled).toBe('launcher disabled');
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-admit-resource-host',
			symbol: 'admitResourceHost',
			state: 'explains-a-disabled-or-missing-launcher',
			evidence: 'examples-cases',
			file: 'explains-a-disabled-or-missing-launcher.json'
		},
		[
			{
				name: 'missing launcher and sample report stale machine data',
				input: { host: missingHost, work, candidate, reservations: [] },
				output: missing
			},
			{
				name: 'disabled launcher with a sample reports launcher state',
				input: { host: disabledHost, work, candidate, reservations: [] },
				output: disabled
			}
		]
	);
});

test('Applies due placement holds before launcher checks', () => {
	const requestedHost = { ...host, runner: null };
	const requestedWork = { ...work, due: true, requestedNode: 'mb2' };
	const requestedInput = { host: requestedHost, work: requestedWork, candidate, reservations: [] };
	const wrongNode = admitResourceHost(
		requestedInput.host,
		requestedInput.work,
		requestedInput.candidate,
		requestedInput.reservations
	);
	expect(wrongNode).toBe('not the requested computer (mb2)');
	const sharedHost = { ...host, role: 'shared' as const, runner: null };
	const sharedWork = { ...work, due: true };
	const sharedInput = { host: sharedHost, work: sharedWork, candidate, reservations: [] };
	const shared = admitResourceHost(
		sharedInput.host,
		sharedInput.work,
		sharedInput.candidate,
		sharedInput.reservations
	);
	expect(shared).toBe('shared box is reserved for light work');
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-admit-resource-host',
			symbol: 'admitResourceHost',
			state: 'applies-due-placement-holds-before-launcher-checks',
			evidence: 'examples-cases',
			file: 'applies-due-placement-holds-before-launcher-checks.json'
		},
		[
			{
				name: 'explicit due computer is checked before launcher',
				input: requestedInput,
				output: wrongNode
			},
			{
				name: 'shared due host rejects non-light work before launcher',
				input: sharedInput,
				output: shared
			}
		]
	);
});
