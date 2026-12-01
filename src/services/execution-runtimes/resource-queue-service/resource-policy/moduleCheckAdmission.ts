// @harness-uid u_u27bpvcqbt
import {
	mib,
	moduleTaskCheckLabel,
	type ResourceJob,
	type ResourceSnapshot
} from '../../../../core/execution-runtimes/resourceTypes';

/** Keep two cores for the host and one more for release checks or deploy work. */
export function moduleCheckTarget(cores: number, cpuAvailable: number): number {
	const reserve = Math.min(3, Math.max(0, Math.floor(cores) - 1));
	return Math.max(0, Math.min(Math.floor(cores) - reserve, Math.floor(cpuAvailable) - reserve));
}

export function limitModuleChecks(
	jobs: ResourceJob[],
	sample: ResourceSnapshot,
	order: (left: ResourceJob, right: ResourceJob) => number
) {
	const isModuleCheck = (job: ResourceJob) => !job.parentId && job.label === moduleTaskCheckLabel;
	const running = jobs.filter((job) => job.state === 'running' && isModuleCheck(job));
	const target = moduleCheckTarget(sample.usableCores, sample.cpuAvailableCores);
	let memory = sample.memoryAvailableBytes - sample.memoryTotalBytes * 0.15;
	for (const job of running) memory -= job.memoryMiB * mib;
	const queued = jobs.filter((job) => job.state === 'queued' && isModuleCheck(job)).sort(order);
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
