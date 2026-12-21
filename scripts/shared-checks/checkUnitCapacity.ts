import { freemem, totalmem, availableParallelism } from 'node:os';
const MiB = 1024 * 1024;
export function contextLimit(free = freemem(), total = totalmem(), cpu = availableParallelism()) {
	if (![free, total, cpu].every((n) => Number.isFinite(n) && n > 0) || free > total) return 1;
	// Keep the same 8 GiB floor as the host's unit workers, even on smaller laptops.
	const reserve = Math.max(8192 * MiB, total * 0.15);
	return Math.max(1, Math.min(cpu, Math.floor((free - reserve) / (320 * MiB))));
}

export function poolSlots(
	request?: string,
	platform = process.platform,
	cores = availableParallelism()
) {
	if (request === undefined) return platform === 'darwin' ? 8 : 4;
	const n = Number(request);
	if (!Number.isInteger(n) || n < 1 || n > Math.min(16, cores))
		throw Error('Invalid browser context count');
	return n;
}

import type { UnitJob, Receipt } from './checkUnitProtocol.types';
export async function scheduleNative(
	jobs: UnitJob[],
	cap: () => number,
	available: () => Promise<number>,
	run: (batch: UnitJob[], limit: () => number) => Promise<Receipt[]>,
	platform = process.platform
): Promise<Receipt[]> {
	return run(jobs, cap);
}
