import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { defaultResourcePlacementPolicy } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type {
	ResourceHost,
	ResourceWork
} from '../../src/core/execution-runtimes/resourcePlacementTypes';
import { chooseResourceHost } from '../../src/services/execution-runtimes/resource-placement/chooseResourceHost';

const now = 1_000_000;
const work: ResourceWork = {
	kind: 'general',
	request: { cpus: 1, memoryMiB: 2048 },
	project: 'harness',
	cli: null,
	repo: null,
	heavy: false,
	light: true,
	due: false,
	requestedNode: null
};

function host(node: string, role: ResourceHost['role']): ResourceHost {
	return {
		node,
		role,
		workload: { agentSessions: 0, heavyGroups: 0 },
		snapshot: {
			status: 'available',
			sampledAt: now,
			logicalCores: 8,
			usableCores: 8,
			cpuUsedPercent: 25,
			cpuAvailableCores: 6,
			memoryTotalBytes: 32 * 2 ** 30,
			memoryAvailableBytes: 16 * 2 ** 30,
			memoryPressure: 'normal'
		},
		runner: {
			enabled: true,
			maxConcurrent: 4,
			activeSessions: 0,
			otherActiveSessions: 0,
			diskHold: null,
			quotaHolds: {},
			codexPaused: false,
			projects: ['harness'],
			repoPaths: [],
			homeProjects: [],
			otherMax: null,
			otherCores: null,
			otherCpuPercent: 0,
			otherLoadLimitCores: null
		}
	};
}

test('Chooses the primary computer for heavy codex work', () => {
	const heavyWork: ResourceWork = {
		...work,
		kind: 'codex',
		cli: 'codex',
		heavy: true,
		light: false
	};
	const input = {
		hosts: [host('mac', 'primary')],
		work: heavyWork,
		reservations: [],
		policy: defaultResourcePlacementPolicy,
		now
	};
	const result = chooseResourceHost(input);
	expect(result).toEqual({
		node: 'mac',
		why: 'heavy codex; runs Chief of Staff and many Codex sessions; 16 GB RAM free, load 2/8 cores, 0 agent session(s)'
	});
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-choose-resource-host',
			symbol: 'chooseResourceHost',
			evidence: 'examples-cases',
			state: 'chooses-the-primary-computer-for-heavy-codex-work',
			file: 'chooses-the-primary-computer-for-heavy-codex-work.json'
		},
		[{ name: 'healthy primary host for heavy Codex work', input, output: result }]
	);
});

test('Prefers the shared box for light work', () => {
	const input = {
		hosts: [host('mac', 'primary'), host('box', 'shared')],
		work,
		reservations: [],
		policy: defaultResourcePlacementPolicy,
		now
	};
	const result = chooseResourceHost(input);
	expect(result.node).toBe('box');
	expect(result.why.startsWith('light general; ')).toBe(true);
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-choose-resource-host',
			symbol: 'chooseResourceHost',
			evidence: 'examples-cases',
			state: 'prefers-the-shared-box-for-light-work',
			file: 'prefers-the-shared-box-for-light-work.json'
		},
		[{ name: 'light general work on primary and shared hosts', input, output: result }]
	);
});

test('Returns no runner for no hosts', () => {
	const input = { hosts: [], work, reservations: [], policy: defaultResourcePlacementPolicy, now };
	const result = chooseResourceHost(input);
	expect(result).toEqual({ node: null, why: 'no runner available' });
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-choose-resource-host',
			symbol: 'chooseResourceHost',
			evidence: 'examples-cases',
			state: 'returns-no-runner-for-no-hosts',
			file: 'returns-no-runner-for-no-hosts.json'
		},
		[{ name: 'light work with no candidate hosts', input, output: result }]
	);
});

test('Explains every blocked host', () => {
	const mac = host('mac', 'primary');
	if (!mac.runner) throw new Error('expected runner fixture');
	mac.runner.diskHold = 'disk nearly full';
	const mb2: ResourceHost = {
		node: 'mb2',
		role: 'runner',
		workload: { agentSessions: 0, heavyGroups: 0 },
		snapshot: null,
		runner: null
	};
	const input = {
		hosts: [mac, mb2],
		work,
		reservations: [],
		policy: defaultResourcePlacementPolicy,
		now
	};
	const result = chooseResourceHost(input);
	expect(result.node).toBeNull();
	expect(result.why).toContain('mac: disk nearly full');
	expect(result.why).toContain('mb2: no fresh machine sample');
	expect(result.why).toBe('mac: disk nearly full; mb2: no fresh machine sample');
	recordExampleCases(
		{
			unitId: 'function.execution-runtimes-choose-resource-host',
			symbol: 'chooseResourceHost',
			evidence: 'examples-cases',
			state: 'explains-every-blocked-host',
			file: 'explains-every-blocked-host.json'
		},
		[{ name: 'disk held primary and unsampled runner', input, output: result }]
	);
});
