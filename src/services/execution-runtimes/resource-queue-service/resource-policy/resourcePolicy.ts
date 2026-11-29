// @harness-uid u_u27bpvcqbt
import {
	mib,
	resourcePriorities,
	moduleTaskCheckLabel,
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
/** Reservations deliberately remain additional to observed load: a newly admitted task may not be busy yet. */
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
	const checks = checksWithoutModelTurns(jobs);
	const admitted = limitModuleChecks(scopedOnly ? scopedJobs(checks) : checks, sample);
	if (admitted.length === 0)
		return {
			granted: [],
			reason: pressure ?? (checks.length ? 'Waiting for module check CPU capacity' : null)
		};
	return grantEligibleChecks(admitted, sample, config);
}

function grantEligibleChecks(
	admitted: ResourceJob[],
	sample: ResourceSnapshot,
	config: ResourceConfig
) {
	const ids = new Set(admitted.map((job) => job.id));
	const roots = admitted.filter(
		(job) => !job.parentId || (job.state === 'running' && !ids.has(job.parentId))
	);
	const available = {
		cpu: sample.cpuAvailableCores - (sample.usableCores * config.cpuReservePercent) / 100,
		memory: sample.memoryAvailableBytes - memoryReserve(sample, config)
	};
	const granted = grantPool(roots, available.cpu, available.memory);
	for (const job of roots) if (granted.includes(job.id)) spend(job, available);
	granted.push(...grantChildren(admitted, available));
	return { granted, reason: granted.length ? null : 'Waiting for CPU and memory reservations' };
}
function grantPool(jobs: ResourceJob[], cpu: number, memory: number): string[] {
	const running = jobs.filter((j) => j.state === 'running');
	cpu -= running.reduce((n, j) => n + j.cpus, 0);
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

/** Keep two cores for the host and one more for release checks or deploy work. */
export function moduleCheckTarget(cores: number, cpuAvailable: number): number {
	const reserve = Math.min(3, Math.max(0, Math.floor(cores) - 1));
	return Math.max(0, Math.min(Math.floor(cores) - reserve, Math.floor(cpuAvailable) - reserve));
}

function limitModuleChecks(jobs: ResourceJob[], sample: ResourceSnapshot) {
	const isModuleCheck = (job: ResourceJob) => !job.parentId && job.label === moduleTaskCheckLabel;
	const running = jobs.filter((job) => job.state === 'running' && isModuleCheck(job));
	const target = moduleCheckTarget(sample.usableCores, sample.cpuAvailableCores);
	let memory = sample.memoryAvailableBytes - sample.memoryTotalBytes * 0.15;
	for (const job of running) memory -= job.memoryMiB * mib;
	const queued = jobs
		.filter((job) => job.state === 'queued' && isModuleCheck(job))
		.sort(queueOrder);
	const eligible = new Set<string>();
	for (const job of queued) {
		if (running.length + eligible.size >= target || job.memoryMiB * mib > memory) break;
		eligible.add(job.id);
		memory -= job.memoryMiB * mib;
	}
	return jobs.filter(
		(job) => !isModuleCheck(job) || job.state === 'running' || eligible.has(job.id)
	);
}

/** Model turns already hold an adaptive worker lease. Their nested commands consume check slots. */
function checksWithoutModelTurns(jobs: ResourceJob[]) {
	const modelTurns = new Set(jobs.filter(({ modelTurn }) => modelTurn).map(({ id }) => id));
	return jobs
		.filter(({ modelTurn }) => !modelTurn)
		.map((job) =>
			job.parentId && modelTurns.has(job.parentId) ? { ...job, parentId: undefined } : job
		);
}
