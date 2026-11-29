/** Examples for rankResourcePlacement: each state calls the real unit via place() and records the placement. */
import { test } from 'vitest';
import { recordExampleCases } from '../support/recordExampleCases';
import { expect } from '../verificationExpect';
import { rankResourcePlacement } from '../../src/services/execution-runtimes/resource-placement/rankResourcePlacement';
import { defaultResourcePlacementPolicy as policy } from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type * as Types from '../../src/core/execution-runtimes/resourcePlacementTypes';
import type { ResourceSnapshot } from '../../src/core/execution-runtimes/resourceTypes';

const GiB = 1024 ** 3;
const now = Date.parse('2026-11-21T22:30:00Z');
const recorded = {
	unitId: 'function.execution-runtimes-rank-resource-placement',
	symbol: 'rankResourcePlacement',
	evidence: 'examples-cases'
};

function snapshot(changes: Partial<ResourceSnapshot> = {}): ResourceSnapshot {
	const base = { status: 'available', sampledAt: now - 30_000, logicalCores: 10, usableCores: 10 };
	const load = { cpuUsedPercent: 20, cpuAvailableCores: 8, memoryTotalBytes: 32 * GiB };
	const free = { memoryAvailableBytes: 16 * GiB, memoryPressure: 'normal' };
	return { ...base, ...load, ...free, ...changes } as ResourceSnapshot;
}

function host(node: string, role: Types.ResourceHostRole, sample: ResourceSnapshot | null, n = 0) {
	return {
		node,
		role,
		snapshot: sample,
		workload: { agentSessions: n, heavyGroups: 0 },
		runner: null
	};
}

function work(kind: Types.ResourceWorkKind, memoryMiB = 4096): Types.ResourceWork {
	const none = { project: null, cli: null, repo: null, requestedNode: null };
	return { kind, request: { cpus: 1, memoryMiB }, ...none, heavy: false, light: false, due: false };
}

function place(hosts: Types.ResourceHost[], kind: Types.ResourceWorkKind = 'general', mem = 4096) {
	return rankResourcePlacement(hosts, work(kind, mem), policy, now);
}

const order = (out: ReturnType<typeof place>) => out.ranked.map((c) => c.node);
// Recorded input: each computer's name, role, workload and snapshot as passed to the unit.
const scene = (hosts: Types.ResourceHost[], kind = 'general', memoryMiB = 4096) => ({
	hosts: hosts.map(({ node, role, workload, snapshot }) => ({ node, role, workload, snapshot })),
	kind,
	memoryMiB
});

test('Recommends nothing when there are no computers', () => {
	const out = place([]);
	expect(out).toEqual({ kind: 'general', needsMemoryMiB: 4096, recommended: null, ranked: [] });
	recordExampleCases(
		{
			...recorded,
			state: 'recommends-nothing-when-there-are-no-computers',
			file: 'recommends-nothing-when-there-are-no-computers.json'
		},
		[{ name: 'general work, no computers', input: scene([]), output: out }]
	);
});

test('Recommends the only computer when it fits', () => {
	const hosts = [host('mac-a', 'other', snapshot())];
	const out = place(hosts);
	expect(out.recommended).toBe('mac-a');
	expect(out.ranked).toMatchObject([{ node: 'mac-a', role: 'other', fits: true, score: 71 }]);
	expect(out.ranked[0].status).toBe('ok');
	expect(out.ranked[0].reasons).toEqual(['16 GB RAM free, load 2/10 cores, 0 agent session(s)']);
	recordExampleCases(
		{
			...recorded,
			state: 'recommends-the-only-computer-when-it-fits',
			file: 'recommends-the-only-computer-when-it-fits.json'
		},
		[{ name: 'one idle computer', input: scene(hosts), output: out }]
	);
});

test('Recommends nothing when no computer fits', () => {
	const hosts = [
		host('mac-off', 'other', null),
		host('mac-warn', 'other', snapshot({ memoryPressure: 'warning' })),
		host('mac-small', 'other', snapshot({ memoryAvailableBytes: 5 * GiB }))
	];
	const out = place(hosts);
	expect(out.recommended).toBeNull();
	expect(out.ranked).toMatchObject([
		{ node: 'mac-warn', status: 'overloaded', fits: false },
		{ node: 'mac-small', status: 'ok', fits: false },
		{ node: 'mac-off', status: 'offline', fits: false, score: -Infinity }
	]);
	const [warn, small, off] = out.ranked;
	expect(warn.reasons).toContain('overloaded: Memory pressure is warning');
	expect(small.reasons).toContain('would leave 1 GB free (needs 4 GB, keeps 2 GB)');
	expect(off.reasons).toEqual(['offline (never reported a sample)']);
	recordExampleCases(
		{
			...recorded,
			state: 'recommends-nothing-when-no-computer-fits',
			file: 'recommends-nothing-when-no-computer-fits.json'
		},
		[{ name: 'offline, overloaded and low-memory computers', input: scene(hosts), output: out }]
	);
});

test('Ranks fitting computers first, then by score', () => {
	const hosts = [
		host('mac-tight', 'other', snapshot({ memoryAvailableBytes: 6 * GiB })),
		host('mac-busy', 'other', snapshot({ cpuAvailableCores: 2 }), 2),
		host('mac-idle', 'other', snapshot({ cpuAvailableCores: 10, cpuUsedPercent: 0 }))
	];
	const out = place(hosts, 'general', 8192);
	expect(out.recommended).toBe('mac-idle');
	expect(order(out)).toEqual(['mac-idle', 'mac-busy', 'mac-tight']);
	expect(out.ranked.map((c) => c.score)).toEqual([69, 8, 40]);
	expect(out.ranked.map((c) => c.fits)).toEqual([true, true, false]);
	expect(out.ranked[1].status).toBe('busy');
	recordExampleCases(
		{
			...recorded,
			state: 'ranks-fitting-computers-first-then-by-score',
			file: 'ranks-fitting-computers-first-then-by-score.json'
		},
		[
			{
				name: 'busy fits low, tight does not fit',
				input: scene(hosts, 'general', 8192),
				output: out
			}
		]
	);
});

test('Prefers the computer whose role suits the work kind', () => {
	const hosts = [
		host('mac-primary', 'primary', snapshot()),
		host('mac-runner', 'runner', snapshot())
	];
	const claude = place(hosts, 'claude');
	const codex = place(hosts, 'codex');
	expect(claude.recommended).toBe('mac-runner');
	expect(claude.ranked.map((c) => c.score)).toEqual([101, 71]);
	expect(claude.ranked[0].reasons).toContain('preferred for claude');
	expect(codex.recommended).toBe('mac-primary');
	expect(codex.ranked.map((c) => c.score)).toEqual([96, 71]);
	expect(codex.ranked[0].reasons).toContain('preferred for codex');
	recordExampleCases(
		{
			...recorded,
			state: 'prefers-the-computer-whose-role-suits-the-work-kind',
			file: 'prefers-the-computer-whose-role-suits-the-work-kind.json'
		},
		[
			{ name: 'claude work prefers the runner', input: scene(hosts, 'claude'), output: claude },
			{ name: 'codex work prefers the primary', input: scene(hosts, 'codex'), output: codex }
		]
	);
});

test('Treats stale or missing telemetry as offline and ranks it last', () => {
	const hosts = [
		host('mac-stale', 'other', snapshot({ sampledAt: now - 6 * 60_000 })),
		host('mac-down', 'other', snapshot({ status: 'unavailable', reason: 'sampler stopped' })),
		host('mac-a', 'other', snapshot())
	];
	const out = place(hosts);
	expect(out.recommended).toBe('mac-a');
	expect(order(out)).toEqual(['mac-a', 'mac-stale', 'mac-down']);
	expect(out.ranked[1]).toMatchObject({ status: 'offline', fits: false, score: -Infinity });
	expect(out.ranked[1].reasons).toEqual(['offline (no sample for 6 min)']);
	expect(out.ranked[2]).toMatchObject({ status: 'offline', fits: false, score: -Infinity });
	expect(out.ranked[2].reasons).toEqual(['offline (sampler stopped)']);
	recordExampleCases(
		{
			...recorded,
			state: 'treats-stale-or-missing-telemetry-as-offline-and-ranks-it-last',
			file: 'treats-stale-or-missing-telemetry-as-offline-and-ranks-it-last.json'
		},
		[{ name: 'stale sample and stopped sampler rank last', input: scene(hosts), output: out }]
	);
});

test('Keeps work off the shared computer while it is busy', () => {
	const hosts = [
		host('box', 'shared', snapshot({ cpuAvailableCores: 2 })),
		host('mac-a', 'other', snapshot({ cpuAvailableCores: 2 }))
	];
	const busy = place(hosts);
	expect(busy.recommended).toBe('mac-a');
	expect(order(busy)).toEqual(['mac-a', 'box']);
	expect(busy.ranked[1]).toMatchObject({ fits: false, status: 'busy', score: -5 });
	expect(busy.ranked[1].reasons).toContain('shared box is already busy');
	const idleHosts = [host('box', 'shared', snapshot())];
	const idle = place(idleHosts);
	expect(idle.recommended).toBe('box');
	expect(idle.ranked[0]).toMatchObject({ fits: true, score: 40 });
	recordExampleCases(
		{
			...recorded,
			state: 'keeps-work-off-the-shared-computer-while-it-is-busy',
			file: 'keeps-work-off-the-shared-computer-while-it-is-busy.json'
		},
		[
			{ name: 'busy shared box loses to idle other computer', input: scene(hosts), output: busy },
			{ name: 'idle shared box is recommended', input: scene(idleHosts), output: idle }
		]
	);
});
