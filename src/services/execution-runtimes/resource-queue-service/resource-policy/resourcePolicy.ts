// @harness-uid u_u27bpvcqbt
import { limits } from '../../../../../output/built-factories/TestFactory/steps/prepare-env/electron-guard/policy';
import {
	mib,
	resourcePriorities,
	scopedVerificationLabel,
	type ResourceConfig,
	type ResourceJob,
	type ResourceRequest,
	type ResourceSnapshot
} from '../../../../core/execution-runtimes/resourceTypes';
import type { Budget } from './resourcePolicy.types';
export type { Budget } from './resourcePolicy.types';
export function resourcePressure(
	sample: ResourceSnapshot,
	config: ResourceConfig,
	now = Date.now()
): string | null {
	if (
		sample.status !== 'available' ||
		now - sample.sampledAt > config.staleSampleMs ||
		sample.sampledAt > now + 1000
	)
		return 'Resource telemetry is unavailable or stale';
	if (invalidTelemetry(sample)) return 'Invalid resource telemetry';
	if (sample.memoryPressure !== 'normal') return `Memory pressure is ${sample.memoryPressure}`;
	if (sample.cpuAvailableCores < (sample.usableCores * config.cpuReservePercent) / 100)
		return 'CPU reserve is exhausted';
	if (sample.memoryAvailableBytes < memoryReserve(sample, config))
		return 'Memory reserve is exhausted';
	return null;
}
export function memoryReserve(sample: ResourceSnapshot, config: ResourceConfig): number {
	const total = sample.memoryTotalBytes;
	const floor = config.minMemoryReserveMiB * mib;
	return Math.max(
		(total * config.memoryReservePercent) / 100,
		// A worker smaller than the absolute reserve needs a proportional floor.
		floor >= total ? total / 4 : floor
	);
}
export function impossibleRequest(
	request: ResourceRequest,
	sample: ResourceSnapshot,
	config: ResourceConfig
): boolean {
	if (sample.status !== 'available') return false;
	return (
		request.cpus > sample.usableCores * (1 - config.cpuReservePercent / 100) ||
		request.memoryMiB * mib > sample.memoryTotalBytes - memoryReserve(sample, config)
	);
}
/** A brake holds back heavy jobs that have not started; running and small work carries on. */
function withoutBraked(jobs: ResourceJob[], braked: string | undefined): ResourceJob[] {
	if (!braked) return jobs;
	return jobs.filter((job) => job.state !== 'queued' || job.memoryMiB < limits.heavyJobMiB);
}
function blocked(braked: string | undefined, pressure: string | null) {
	return braked ?? pressure;
}
function waiting(braked: string | undefined): string {
	return braked ?? 'Waiting for CPU and memory reservations';
}
/** A started task needs this long before the measured load shows what it uses. */
const warmUpMs = 30_000;
export function resourcePolicy(
	jobs: ResourceJob[],
	sample: ResourceSnapshot,
	config: ResourceConfig,
	now = Date.now()
) {
	const pressure = resourcePressure(sample, config, now);
	// Under memory pressure alone, only scoped verification checks are still admitted.
	const scopedOnly =
		pressure !== null && !resourcePressure({ ...sample, memoryPressure: 'normal' }, config, now);
	if (pressure && !scopedOnly) return { granted: [], reason: pressure };
	const braked = sample.heavyBrake;
	const admitted = withoutBraked(scopedOnly ? scopedJobs(jobs) : jobs, braked);
	if (admitted.length === 0) return { granted: [], reason: blocked(braked, pressure) };
	const ids = new Set(admitted.map((job) => job.id));
	const roots = admitted.filter(
		(job) => !job.parentId || (job.state === 'running' && !ids.has(job.parentId))
	);
	const available = {
		cpu: sample.cpuAvailableCores - (sample.usableCores * config.cpuReservePercent) / 100,
		memory: sample.memoryAvailableBytes - memoryReserve(sample, config)
	};
	const capacity = sample.usableCores * (1 - config.cpuReservePercent / 100);
	const cpu = poolCpu(roots, { measured: available.cpu, capacity }, now);
	const granted = grantPool(roots, cpu, available.memory);
	for (const job of roots) if (granted.includes(job.id)) spend(job, available);
	granted.push(...grantChildren(admitted, available));
	return {
		granted,
		reason: granted.length ? null : waiting(braked)
	};
}
/**
 * CPU left for new tasks. Measured load already includes a busy task, so only a task that is still
 * starting is subtracted from it. All reservations together still never exceed the computer.
 */
function poolCpu(jobs: ResourceJob[], room: { measured: number; capacity: number }, now: number) {
	const running = jobs.filter((job) => job.state === 'running');
	const reserved = (list: ResourceJob[]) => list.reduce((sum, job) => sum + job.cpus, 0);
	const starting = running.filter((job) => {
		const age = now - Date.parse(job.workerStarted ?? '');
		return !(age >= warmUpMs);
	});
	return Math.min(room.measured - reserved(starting), room.capacity - reserved(running));
}
/** Memory stays additional to the measured use, because a task's use keeps growing. */
function grantPool(jobs: ResourceJob[], cpu: number, memory: number): string[] {
	const running = jobs.filter((j) => j.state === 'running');
	memory -= running.reduce((n, j) => n + j.memoryMiB * mib, 0);
	const queued = jobs.filter((j) => j.state === 'queued').sort(queueOrder);
	const granted: string[] = [];
	for (const job of queued) {
		if (job.cpus > cpu || job.memoryMiB * mib > memory) break;
		granted.push(job.id);
		cpu -= job.cpus;
		memory -= job.memoryMiB * mib;
	}
	return granted;
}

function invalidTelemetry(sample: ResourceSnapshot): boolean {
	const values = [
		sample.sampledAt,
		sample.logicalCores,
		sample.usableCores,
		sample.cpuAvailableCores,
		sample.memoryTotalBytes,
		sample.memoryAvailableBytes,
		sample.cpuUsedPercent
	];
	return (
		values.some((n) => n === null || !Number.isFinite(n)) ||
		invalidCpu(sample) ||
		invalidMemory(sample)
	);
}
function invalidCpu(sample: ResourceSnapshot): boolean {
	return (
		sample.logicalCores <= 0 ||
		sample.usableCores <= 0 ||
		sample.usableCores > sample.logicalCores ||
		sample.cpuAvailableCores < 0 ||
		sample.cpuAvailableCores > sample.usableCores ||
		sample.cpuUsedPercent! < 0 ||
		sample.cpuUsedPercent! > 100
	);
}
function invalidMemory(sample: ResourceSnapshot): boolean {
	return (
		sample.memoryTotalBytes <= 0 ||
		sample.memoryAvailableBytes < 0 ||
		sample.memoryAvailableBytes > sample.memoryTotalBytes
	);
}
function queueOrder(a: ResourceJob, b: ResourceJob): number {
	return (
		resourcePriorities.indexOf(a.priority) - resourcePriorities.indexOf(b.priority) ||
		a.sequence - b.sequence
	);
}
function fits(job: ResourceJob, budget: Budget): boolean {
	return job.cpus <= budget.cpu && job.memoryMiB * mib <= budget.memory;
}
function spend(job: ResourceJob, budget: Budget): void {
	budget.cpu -= job.cpus;
	budget.memory -= job.memoryMiB * mib;
}
/** Parent budgets prevent oversubscription; live headroom still gates each new child. */
function grantChildren(jobs: ResourceJob[], available: Budget): string[] {
	const pools = new Map(
		jobs
			.filter((j) => j.state === 'running')
			.map((j) => [j.id, { cpu: j.cpus, memory: j.memoryMiB * mib }])
	);
	for (const job of jobs) {
		const parent = job.parentId && pools.get(job.parentId);
		if (job.state === 'running' && parent) spend(job, parent);
	}
	const queued = jobs
		.filter((j) => j.state === 'queued' && j.parentId && pools.has(j.parentId))
		.sort(queueOrder);
	const granted: string[] = [],
		blocked = new Set<string>();
	for (const job of queued) {
		const parent = pools.get(job.parentId!)!;
		if (blocked.has(job.parentId!) || !fits(job, parent) || !fits(job, available)) {
			blocked.add(job.parentId!);
			continue;
		}
		granted.push(job.id);
		spend(job, parent);
		spend(job, available);
	}
	return granted;
}
/** Scoped verification jobs and the work nested beneath them. */
function scopedJobs(jobs: ResourceJob[]): ResourceJob[] {
	const byId = new Map(jobs.map((job) => [job.id, job]));
	const scoped = (job: ResourceJob | undefined): boolean =>
		!!job && (job.label === scopedVerificationLabel || scoped(byId.get(job.parentId ?? '')));
	return jobs.filter((job) => scoped(job));
}
