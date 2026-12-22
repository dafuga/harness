// @harness-uid u_dlhorjqopc
import { setTimeout } from 'node:timers/promises';
import { platform } from 'node:os';
import type { ResourceSnapshot } from '../../../../../core/execution-runtimes/resourceTypes';
import { hostMemory } from '../../../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/memory-gate';
import { hostCpuCounters, resourceCpu } from './resourceCpu';
import { CpuIntervalError } from './CpuIntervalError';
/** Samples system-wide counters; never substitutes load average or lifetime process CPU. */
export class HostResourcesAdapter {
	private before: ReturnType<typeof hostCpuCounters> | undefined;
	private pending: Promise<ResourceSnapshot> | undefined;
	sample(): Promise<ResourceSnapshot> {
		this.pending ??= this.measure().finally(() => {
			this.pending = undefined;
		});
		return this.pending;
	}
	private async measure(): Promise<ResourceSnapshot> {
		try {
			if (!this.before) {
				this.before = hostCpuCounters();
				await setTimeout(250);
			}
			const previous = this.before,
				current = hostCpuCounters();
			this.before = current;
			const cpu = resourceCpu(previous, current),
				memory = await hostMemory();
			memory.memoryTotalBytes = Math.min(
				memory.memoryTotalBytes,
				current.limits.memoryTotalBytes ?? Infinity
			);
			memory.memoryAvailableBytes = Math.min(
				memory.memoryAvailableBytes,
				current.limits.memoryAvailableBytes ?? Infinity
			);
			return { status: 'available', sampledAt: Date.now(), ...cpu, ...memory };
		} catch (error) {
			return unavailableSnapshot(error);
		}
	}
}

function unavailableSnapshot(error: unknown): ResourceSnapshot {
	return {
		status: 'unavailable',
		sampledAt: Date.now(),
		logicalCores: 0,
		usableCores: 0,
		cpuUsedPercent: null,
		cpuAvailableCores: 0,
		memoryTotalBytes: 0,
		memoryAvailableBytes: 0,
		memoryPressure: 'unknown',
		reason: error instanceof Error ? error.message : 'Resource probe failed',
		retryable: error instanceof CpuIntervalError || !onLinux()
	};
}

/** A platform probe that itself failed is not known to be Linux, so the sample stays retryable. */
function onLinux(): boolean {
	try {
		return platform() === 'linux';
	} catch {
		return false;
	}
}
