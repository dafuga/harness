// @harness-uid u_4zou4j6afp
import { readFileSync } from 'node:fs';
import { availableParallelism, freemem, totalmem } from 'node:os';
import { unitJobs } from '../../../scripts/shared-checks/checkUnitJobs';
import type { UnitJob } from '../../../scripts/shared-checks/checkUnitProtocol.types';

/**
 * Free memory in bytes. Bun's freemem() on Linux is MemFree, which leaves out reclaimable page
 * cache (a busy NUC showed 11 GiB free with 51 GiB available), so Linux reads MemAvailable.
 */
export function availableMemory(platform = process.platform, meminfo = readMeminfo) {
	const kb = platform === 'linux' ? /^MemAvailable:\s+(\d+) kB$/m.exec(meminfo())?.[1] : undefined;
	return kb ? Number(kb) * 1024 : freemem();
}
function readMeminfo() {
	try {
		return readFileSync('/proc/meminfo', 'utf8');
	} catch {
		return '';
	}
}

// Budget four GiB per page build and leave at least eight GiB and two cores free.
export function appSlots(
	platform = process.platform,
	free = availableMemory(platform) / 2 ** 30,
	total = totalmem() / 2 ** 30,
	cores = availableParallelism()
) {
	if (![free, total, cores].every((n) => Number.isFinite(n) && n > 0) || free > total) return 0;
	const memory = Math.floor((free - Math.max(8, total * 0.15)) / 4);
	return Math.max(0, Math.min(platform === 'darwin' ? 1 : 12, Math.max(1, cores - 2), memory));
}

export function pageJobs(root: string, pages: string[], catalog: UnitJob[] = unitJobs(root)) {
	const wanted = new Set(pages);
	if (!wanted.size || wanted.size !== pages.length) throw Error('Expected unique page names');
	const routes = new Set<string>();
	for (const job of catalog) {
		if (job.shot?.kind === 'page' && wanted.has(job.shot.part)) routes.add(job.shot.route);
	}
	const jobs = catalog.filter(
		({ shot }) =>
			shot &&
			(shot.kind === 'page'
				? wanted.has(shot.part)
				: shot.part === 'AppShell' && routes.has(shot.route))
	);
	for (const page of wanted)
		if (!jobs.some((j) => j.shot?.kind === 'page' && j.shot.part === page))
			throw Error('Unknown page ' + page);
	return jobs;
}
