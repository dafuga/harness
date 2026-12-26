import type { UnitJob, Receipt } from './checkUnitProtocol.types';
import { freemem, totalmem, availableParallelism } from 'node:os';
const MiB = 1024 * 1024;
export function contextLimit(
	free = freemem(),
	total = totalmem(),
	cpu = availableParallelism(),
	dedicated = false
) {
	if (![free, total, cpu].every((n) => Number.isFinite(n) && n > 0) || free > total) return 1;
	// Keep the 8 GiB desktop floor on interactive hosts; dedicated CI runners only need OS headroom.
	const reserve = dedicated
		? Math.max(1024 * MiB, total * 0.1)
		: Math.max(8192 * MiB, total * 0.15);
	return Math.max(1, Math.min(cpu, Math.floor((free - reserve) / (320 * MiB))));
}

export function poolSlots(
	request = process.env.HARNESS_UNIT_POOL_CONTEXTS,
	platform = process.platform,
	cores = availableParallelism()
) {
	if (request === undefined) return platform === 'darwin' ? 8 : 4;
	const n = Number(request);
	if (!Number.isInteger(n) || n < 1 || n > Math.min(16, cores))
		throw Error('Invalid browser context count');
	return n;
}

export async function scheduleNative(
	jobs: UnitJob[],
	cap: () => number,
	available: () => Promise<number>,
	run: (batch: UnitJob[], limit: () => number) => Promise<Receipt[]>,
	platform = process.platform
): Promise<Receipt[]> {
	if (platform !== 'linux' || cap() < 2) return run(jobs, cap);
	const desktop = jobs.filter((job) => job.testFile?.startsWith('packages/desktop/'));
	if (!desktop.length || desktop.length === jobs.length) return run(jobs, cap);
	const slots = Math.min(cap(), await available());
	if (slots < 2) return run(jobs, cap);
	const others = jobs.filter((job) => !job.testFile?.startsWith('packages/desktop/'));
	// Desktop deliberately serializes integration fixtures. Leave one slot for it until it exits.
	let active = true;
	const results = await Promise.allSettled([
		run(desktop, () => 1).finally(() => {
			active = false;
		}),
		run(others, () => (active ? slots - 1 : cap()))
	]);
	return results.flatMap((result) => {
		if (result.status === 'rejected') throw result.reason;
		return result.value;
	});
}
