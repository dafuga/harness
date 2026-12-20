// @harness-uid u_sbz3zzk4fx
import { createHash } from 'node:crypto';
import {
	mib,
	type ResourceConfig,
	type ResourceSnapshot
} from '../../src/core/execution-runtimes/resourceTypes';
import {
	memoryReserve,
	resourcePressure
} from '../../src/services/execution-runtimes/resource-queue-service/resource-policy/resourcePolicy';
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';
import type { CapacityDecision, HostDemand } from './checkPrimaryHostCapacity.types';
import type { CheckPlan, SharedCheck } from './sharedCheck.types';

export const DEFAULT_HOST_DEMAND: HostDemand = { cpus: 1, memoryMiB: 2048 };

function singlePartKey(id: string): string {
	const cleaned = id.trim().replace(/^\.\/+/, '');
	if (!cleaned) return 'root';
	if (cleaned.startsWith('test-factory:')) {
		const factory = cleaned.split(':')[1];
		return factory ? `test-factory:${factory}` : 'test-factory';
	}
	if (cleaned.startsWith('static:')) {
		const parts = cleaned.split(':');
		return `static:${parts[2] || '.'}`;
	}
	const segments = cleaned.split('/').filter(Boolean);
	if (segments[0] === 'packages' && segments[1]) return `packages/${segments[1]}`;
	if (segments.length >= 2) return `${segments[0]}/${segments[1]}`;
	return segments[0] ?? 'root';
}

/** Derive a deterministic code-part key for host affinity (warm caches, deps, built snapshots). */
export function codePartAffinityKey(target: string | SharedCheck | CheckPlan): string {
	if (typeof target === 'string') return singlePartKey(target);
	if ('id' in target) {
		const source =
			target.cwd && target.cwd !== '.' && !target.id.startsWith(`${target.cwd}/`)
				? `${target.cwd}/${target.id}`
				: target.id;
		return singlePartKey(source);
	}
	const counts = new Map<string, number>();
	for (const check of target.checks) {
		const key = codePartAffinityKey(check);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const sorted = [...counts.entries()].sort(
		([leftKey, leftCount], [rightKey, rightCount]) =>
			rightCount - leftCount || leftKey.localeCompare(rightKey)
	);
	return sorted[0]?.[0] ?? 'root';
}

/** Deterministic rendezvous hash order so host changes remap only affected code parts. */
export function stableHostOrder(partKey: string, hosts: readonly string[]): string[] {
	const unique = [...new Set(hosts.map((host) => host.trim()).filter(Boolean))];
	return unique
		.map((host) => ({
			host,
			weight: createHash('sha256').update(`${partKey}\0${host}`).digest('hex')
		}))
		.sort(
			(left, right) =>
				right.weight.localeCompare(left.weight) || left.host.localeCompare(right.host)
		)
		.map((entry) => entry.host);
}

/** Evaluate local CPU, RAM, staleness and memory-pressure headroom via the shared resource policy. */
export function evaluateLocalCapacity(
	sample: ResourceSnapshot,
	config: ResourceConfig,
	demand: HostDemand = DEFAULT_HOST_DEMAND,
	now = Date.now()
): CapacityDecision {
	if (
		!Number.isFinite(demand.cpus) ||
		demand.cpus <= 0 ||
		!Number.isFinite(demand.memoryMiB) ||
		demand.memoryMiB <= 0
	) {
		return {
			admitted: false,
			availableCpu: 0,
			availableMemoryMiB: 0,
			reason: 'Invalid host demand'
		};
	}
	const pressure = resourcePressure(sample, config, now);
	const availableCpu = Math.max(
		0,
		sample.cpuAvailableCores - (sample.usableCores * config.cpuReservePercent) / 100
	);
	const availableMemoryMiB = Math.max(
		0,
		(sample.memoryAvailableBytes - memoryReserve(sample, config)) / mib
	);
	if (pressure) return { admitted: false, availableCpu, availableMemoryMiB, reason: pressure };
	if (availableCpu < demand.cpus) {
		return {
			admitted: false,
			availableCpu,
			availableMemoryMiB,
			reason: `Insufficient CPU headroom (${availableCpu.toFixed(2)} < ${demand.cpus})`
		};
	}
	if (availableMemoryMiB < demand.memoryMiB) {
		return {
			admitted: false,
			availableCpu,
			availableMemoryMiB,
			reason: `Insufficient RAM headroom (${Math.floor(availableMemoryMiB)} < ${demand.memoryMiB} MiB)`
		};
	}
	return { admitted: true, availableCpu, availableMemoryMiB };
}

/** Parse JSON from `tracker place --json`, rejecting malformed payloads safely. */
export function parseTrackerPlacement(raw: string): TrackerPlacement | undefined {
	try {
		const parsed = JSON.parse(raw) as Partial<TrackerPlacement>;
		if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.ranked)) return undefined;
		return parsed as TrackerPlacement;
	} catch {
		return undefined;
	}
}
