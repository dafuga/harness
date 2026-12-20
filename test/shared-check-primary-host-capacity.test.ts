import { describe, expect, test } from 'vitest';
import { mib, resourceConfigSchema } from '../src/core/execution-runtimes/resourceTypes';
import type { TrackerPlacement } from '../src/utils/projects-sessions/trackerMachine.types';
import {
	codePartAffinityKey,
	evaluateLocalCapacity,
	parseTrackerPlacement,
	stableHostOrder
} from '../scripts/shared-checks/checkPrimaryHostCapacity';
import {
	acquireHostGateLease,
	HostLeaseTracker,
	selectCheckHost,
	selectPrimaryDispatchHost
} from '../scripts/shared-checks/checkPrimaryHostLeases';
import { snapshot } from './support/resourceFixture';

function makePlacement(
	entries: Array<{ node: string; status: 'ok' | 'busy' | 'overloaded' | 'offline'; fits: boolean }>
): TrackerPlacement {
	return {
		kind: 'build',
		needs_ram_gb: 4,
		needs_cores: 5,
		recommended: entries.find((entry) => entry.fits)?.node ?? null,
		ranked: entries.map(({ node, status, fits }) => {
			let score: number | null = fits ? 40 : -10;
			if (status === 'offline') score = null;
			return {
				node,
				role: node === 'dcnuc3' ? 'shared' : 'runner',
				status,
				fits,
				score,
				reasons: fits ? ['ok'] : [`${status} or insufficient headroom`]
			};
		})
	};
}

describe('code-part affinity and rendezvous ordering', () => {
	test('derives deterministic keys for paths, checks and plans', () => {
		expect(codePartAffinityKey('packages/reports/src/a.ts')).toBe('packages/reports');
		expect(codePartAffinityKey('scripts/shared-checks/checkNucPull.ts')).toBe(
			'scripts/shared-checks'
		);
		expect(codePartAffinityKey('test-factory:TestFactory:mock')).toBe('test-factory:TestFactory');
		expect(codePartAffinityKey('static:types:packages/desktop')).toBe('static:packages/desktop');
		expect(
			codePartAffinityKey({
				id: 'tests/unit/foo.test.ts',
				cwd: 'packages/hub',
				command: ['bun', 'test']
			})
		).toBe('packages/hub');
		expect(
			codePartAffinityKey({
				mode: 'focused',
				checks: [
					{ id: 'scripts/shared-checks/a.ts', command: [] },
					{ id: 'packages/reports/a.ts', command: [] },
					{ id: 'packages/reports/b.ts', command: [] }
				]
			})
		).toBe('packages/reports');
		expect(codePartAffinityKey('')).toBe('root');
	});

	test('keeps stable ordering and minimizes remapping when MB2 joins or leaves', () => {
		const twoHosts = ['daniel-primary-mbp', 'dcnuc3'];
		const threeHosts = ['daniel-primary-mbp', 'dcnuc3', 'harbor-mbp-2'];
		const first = stableHostOrder('packages/reports', twoHosts);
		expect(stableHostOrder('packages/reports', [...twoHosts].reverse())).toEqual(first);
		for (const part of [
			'packages/reports',
			'packages/desktop',
			'scripts/shared-checks',
			'src/services',
			'test-factory:TestFactory'
		]) {
			const withoutMb2 = stableHostOrder(part, twoHosts);
			const withMb2 = stableHostOrder(part, threeHosts).filter((host) => host !== 'harbor-mbp-2');
			expect(withMb2).toEqual(withoutMb2);
		}
	});
});

describe('CPU, RAM and availability gating', () => {
	const config = resourceConfigSchema.parse({});
	const now = 1_000_000;
	const healthy = snapshot({
		sampledAt: now,
		usableCores: 8,
		logicalCores: 8,
		cpuAvailableCores: 6,
		memoryTotalBytes: 32_768 * mib,
		memoryAvailableBytes: 16_384 * mib
	});

	test('admits healthy headroom and rejects pressure, staleness, invalid demand or tight reserves', () => {
		const check = (sample: typeof healthy, cpus: number, memoryMiB: number) =>
			evaluateLocalCapacity(sample, config, { cpus, memoryMiB }, now).admitted;
		expect(check(healthy, 2, 4096)).toBe(true);
		expect(check({ ...healthy, memoryPressure: 'warning' }, 1, 512)).toBe(false);
		expect(check({ ...healthy, sampledAt: now - config.staleSampleMs - 1 }, 1, 512)).toBe(false);
		expect(check(healthy, 10, 512)).toBe(false);
		expect(check(healthy, 1, 30_000)).toBe(false);
		expect(check(healthy, 0, 512)).toBe(false);
		expect(check({ ...healthy, status: 'unavailable' }, 1, 512)).toBe(false);
	});

	test('parses valid placement JSON and rejects malformed payloads safely', () => {
		const valid = makePlacement([{ node: 'dcnuc3', status: 'ok', fits: true }]);
		expect(parseTrackerPlacement(JSON.stringify(valid))).toEqual(valid);
		expect(parseTrackerPlacement('not json')).toBeUndefined();
		expect(parseTrackerPlacement('{}')).toBeUndefined();
		expect(parseTrackerPlacement('null')).toBeUndefined();
	});
});

describe('host selection with stable affinity, busy fallback and E2E guard', () => {
	const hosts = ['daniel-primary-mbp', 'dcnuc3', 'harbor-mbp-2'];
	const partKey = 'packages/reports';
	const [preferred, second, third] = stableHostOrder(partKey, hosts) as [string, string, string];
	const allHealthy = makePlacement(hosts.map((node) => ({ node, status: 'ok', fits: true })));

	test('picks preferred affine host and falls back when overloaded or lease-capped', () => {
		const direct = selectCheckHost({ partKey, hosts, placement: allHealthy });
		expect(direct).toMatchObject({
			host: preferred,
			preferredHost: preferred,
			usedFallback: false
		});

		const busy = makePlacement([
			{ node: preferred, status: 'overloaded', fits: false },
			{ node: second, status: 'ok', fits: true },
			{ node: third, status: 'ok', fits: true }
		]);
		const fallback = selectCheckHost({ partKey, hosts, placement: busy });
		expect(fallback).toMatchObject({ host: second, usedFallback: true });
		expect(fallback.reason).toContain(preferred);

		const capped = selectCheckHost({
			partKey,
			hosts,
			placement: allHealthy,
			activeLeases: new Map([[preferred, 2]]),
			maxLeases: new Map([[preferred, 2]])
		});
		expect(capped).toMatchObject({ host: second, usedFallback: true });
		expect(capped.reason).toContain('lease cap');

		const offline = makePlacement(hosts.map((node) => ({ node, status: 'offline', fits: false })));
		expect(selectCheckHost({ partKey, hosts, placement: offline }).host).toBeUndefined();
		expect(selectCheckHost({ partKey, hosts, placement: undefined }).host).toBeUndefined();
	});

	test('preserves allowed browser host policy without silently widening E2E', () => {
		const decision = selectCheckHost({
			partKey: 'packages/desktop',
			hosts,
			placement: allHealthy,
			browserRequired: true,
			allowedBrowserHosts: ['harbor-mbp-2']
		});
		expect(decision.host).toBe('harbor-mbp-2');
		expect(decision.candidates.map((c) => c.host)).toEqual(['harbor-mbp-2']);
	});
});

describe('bounded parallel lease tracker and host dispatch gate', () => {
	test('enforces per-host caps, idempotent release and rejects invalid limits', async () => {
		const tracker = new HostLeaseTracker();
		expect(tracker.acquire('dcnuc3', 'part-a', 0)).toBeUndefined();
		expect(tracker.acquire('', 'part-a', 1)).toBeUndefined();
		const first = tracker.acquire('dcnuc3', 'part-a', 2);
		const second = tracker.acquire('dcnuc3', 'part-b', 2);
		expect(tracker.acquire('dcnuc3', 'part-c', 2)).toBeUndefined();
		expect(tracker.activeCounts().get('dcnuc3')).toBe(2);
		first?.release();
		first?.release();
		expect(tracker.activeCounts().get('dcnuc3')).toBe(1);
		const third = tracker.acquire('dcnuc3', 'part-c', 2);
		expect(third).toBeDefined();
		second?.release();
		third?.release();
		expect(tracker.activeCounts().size).toBe(0);

		const placement = makePlacement([{ node: 'dcnuc3', status: 'ok', fits: true }]);
		const denied = await acquireHostGateLease('dcnuc3', {
			capacity: () => ({ admitted: false, availableCpu: 0, availableMemoryMiB: 0 }),
			placement,
			leases: tracker
		});
		expect(denied.ok).toBe(false);
		const ok = await acquireHostGateLease('dcnuc3', {
			capacity: () => ({ admitted: true, availableCpu: 4, availableMemoryMiB: 8192 }),
			placement,
			leases: tracker,
			defaultMaxLeases: 1
		});
		expect(ok.ok).toBe(true);
		ok.release();
		expect(tracker.activeCounts().size).toBe(0);
		expect(selectPrimaryDispatchHost('test:unit', placement).host).toBeUndefined();
	});
});
