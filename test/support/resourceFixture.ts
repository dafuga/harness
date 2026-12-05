import {
	evidenceRequested,
	recordCapture
} from '../../src/utils/reports-media/record-capture/recordCapture';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	mib,
	resourceConfigSchema,
	resourceRequestSchema,
	type ResourceJob,
	type ResourceSnapshot
} from '../../src/core/execution-runtimes/resourceTypes';
import { ResourceQueueService } from '../../src/services/execution-runtimes/ResourceQueueService';
import { saveResourceConfig } from '../../src/utils/execution-runtimes/resourceConfig';
export const config = resourceConfigSchema.parse({ pollMs: 250 });
export function snapshot(changes: Partial<ResourceSnapshot> = {}): ResourceSnapshot {
	return {
		status: 'available',
		sampledAt: Date.now(),
		logicalCores: 10,
		usableCores: 10,
		cpuUsedPercent: 0,
		cpuAvailableCores: 10,
		memoryTotalBytes: 16 * 1024 * mib,
		memoryAvailableBytes: 16 * 1024 * mib,
		memoryPressure: 'normal',
		...changes
	};
}
export function job(changes: Partial<ResourceJob> = {}): ResourceJob {
	return {
		...resourceRequestSchema.parse({}),
		id: randomUUID(),
		sequence: 1,
		ownerPid: process.pid,
		ownerStarted: 'fixture owner',
		state: 'queued',
		createdAt: Date.now(),
		heartbeatAt: Date.now(),
		notice: null,
		...changes
	};
}

export function abandonedJob(changes: Partial<ResourceJob> = {}): ResourceJob {
	return job({
		state: 'running',
		cpus: 6,
		memoryMiB: 4096,
		ownerPid: 999_999_999,
		ownerStarted: 'dead owner',
		heartbeatAt: Date.now() - 60_000,
		...changes
	});
}

export function resourceQueueFixture(cleanup: Array<() => void>) {
	const home = mkdtempSync(join(tmpdir(), 'resource-service-'));
	saveResourceConfig(config, home);
	let pressure = false;
	const service = new ResourceQueueService({
		home,
		env: {},
		monitor: {
			sample: async () =>
				snapshot({
					memoryPressure: pressure ? 'critical' : 'normal',
					...(pressure ? { memoryAvailableBytes: 128 * mib } : {})
				})
		}
	});
	cleanup.push(() => {
		service.close();
		rmSync(home, { recursive: true, force: true });
	});
	return {
		home,
		service,
		pressure: (value: boolean) => {
			pressure = value;
		}
	};
}

/** One real fixture lifecycle; figures include the shared test process and earlier allocations. */
export function observeResources(units: string[], workload: string) {
	const started = performance.now();
	return () => {
		if (!evidenceRequested()) return;
		const nativeBytes = Boolean(process.versions.bun) && process.platform === 'darwin';
		const rss = process.resourceUsage().maxRSS * (nativeBytes ? 1 : 1024);
		const measurements = units.flatMap((unit) => [
			{
				unit,
				workload,
				target: 'module',
				samples: 1,
				metric: 'latency-fixture-ms',
				unitOfMeasure: 'ms',
				value: performance.now() - started,
				method:
					'Wall time of the actual standardized fixture lifecycle, including setup, assertions and cleanup; not isolated callable latency.'
			},
			{
				unit,
				workload,
				target: 'module',
				samples: 1,
				metric: 'process-peak-rss-bytes',
				unitOfMeasure: 'bytes',
				value: rss,
				method:
					'OS peak RSS of the whole test process, including shared runtime and earlier work; not isolated unit memory or child-process memory.'
			}
		]);
		recordCapture(
			{
				evidence: 'resource-fixture',
				kind: 'benchmark',
				state: 'fixture-lifecycle',
				file: 'resource-' + randomUUID() + '.json',
				mediaType: 'application/json'
			},
			JSON.stringify({ measurements })
		);
	};
}
