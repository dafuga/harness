import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { defaultResourcePlacementPolicy } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type {
	ResourceHost,
	ResourceWork
} from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type { ResourceSnapshot } from '../../src/core/execution-runtimes/resourceTypes';
import { scoreResourceHost } from '../../src/services/execution-runtimes/resource-placement/scoreResourceHost';

const recorded = {
	unitId: 'function.execution-runtimes-score-resource-host',
	symbol: 'scoreResourceHost',
	evidence: 'examples-cases'
};
const GiB = 1024 ** 3;
const snapshot = {
	usableCores: 10,
	cpuAvailableCores: 8,
	memoryAvailableBytes: 16 * GiB,
	memoryTotalBytes: 32 * GiB
} as ResourceSnapshot;
const primary: ResourceHost = {
	node: 'mac',
	role: 'primary',
	snapshot,
	workload: { agentSessions: 0, heavyGroups: 0 },
	runner: null
};
const work = (kind: ResourceWork['kind'], memoryMiB: number): ResourceWork => ({
	kind,
	request: { cpus: 1, memoryMiB },
	project: null,
	cli: null,
	repo: null,
	heavy: false,
	light: false,
	due: false,
	requestedNode: null
});

test('Never fits an offline host', () => {
	const host: ResourceHost = {
		node: 'mb2',
		role: 'runner',
		snapshot: null,
		workload: { agentSessions: 0, heavyGroups: 0 },
		runner: null
	};
	const request = work('codex', 4096);
	const classification = { status: 'offline' as const, reasons: ['stale sample'], ageMs: 600000 };
	const output = scoreResourceHost(host, request, classification, defaultResourcePlacementPolicy);
	expect(output).toEqual({
		node: 'mb2',
		role: 'runner',
		fits: false,
		score: -Infinity,
		status: 'offline',
		reasons: ['dedicated runner for Claude tmux sessions and Playwright', 'offline (stale sample)']
	});
	recordExampleCases(
		{ ...recorded, state: 'never-fits-an-offline-host', file: 'never-fits-an-offline-host.json' },
		[
			{
				name: 'offline runner',
				input: { host, work: request, classification, policy: defaultResourcePlacementPolicy },
				output
			}
		]
	);
});

test('Scores a fitting primary host for codex work', () => {
	const request = work('codex', 4096);
	const classification = { status: 'ok' as const, reasons: [], ageMs: 1000 };
	const output = scoreResourceHost(
		primary,
		request,
		classification,
		defaultResourcePlacementPolicy
	);
	expect(output).toEqual({
		node: 'mac',
		role: 'primary',
		fits: true,
		score: 96,
		status: 'ok',
		reasons: [
			'runs Chief of Staff and many Codex sessions',
			'16 GB RAM free, load 2/10 cores, 0 agent session(s)',
			'preferred for codex'
		]
	});
	recordExampleCases(
		{
			...recorded,
			state: 'scores-a-fitting-primary-host-for-codex-work',
			file: 'scores-a-fitting-primary-host-for-codex-work.json'
		},
		[
			{
				name: 'primary host for codex',
				input: {
					host: primary,
					work: request,
					classification,
					policy: defaultResourcePlacementPolicy
				},
				output
			}
		]
	);
});

test('Refuses work that would leave too little RAM on the shared box', () => {
	const host = { ...primary, node: 'shared-box', role: 'shared' as const };
	const request = work('general', 14336);
	const classification = { status: 'ok' as const, reasons: [], ageMs: 1000 };
	const output = scoreResourceHost(host, request, classification, defaultResourcePlacementPolicy);
	expect(output.fits).toBe(false);
	expect(output.reasons).toContain(
		'shared by all bots; keeps headroom (at least 4 GB free after the job)'
	);
	expect(output.reasons).toContain('would leave 2 GB free (needs 14 GB, keeps 4 GB)');
	recordExampleCases(
		{
			...recorded,
			state: 'refuses-work-that-would-leave-too-little-ram-on-the-shared-box',
			file: 'refuses-work-that-would-leave-too-little-ram-on-the-shared-box.json'
		},
		[
			{
				name: 'shared host preserves RAM headroom',
				input: { host, work: request, classification, policy: defaultResourcePlacementPolicy },
				output
			}
		]
	);
});

test('Refuses an overloaded host', () => {
	const request = work('codex', 4096);
	const classification = {
		status: 'overloaded' as const,
		reasons: ['memory reserve exhausted'],
		ageMs: 0
	};
	const output = scoreResourceHost(
		primary,
		request,
		classification,
		defaultResourcePlacementPolicy
	);
	expect(output.fits).toBe(false);
	expect(output.status).toBe('overloaded');
	expect(output.reasons).toContain('overloaded: memory reserve exhausted');
	recordExampleCases(
		{ ...recorded, state: 'refuses-an-overloaded-host', file: 'refuses-an-overloaded-host.json' },
		[
			{
				name: 'overloaded primary host',
				input: {
					host: primary,
					work: request,
					classification,
					policy: defaultResourcePlacementPolicy
				},
				output
			}
		]
	);
});
