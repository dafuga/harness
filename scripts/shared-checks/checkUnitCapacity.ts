import { freemem, totalmem, availableParallelism } from 'node:os';
const MiB = 1024 * 1024;
export function contextLimit(free = freemem(), total = totalmem(), cpu = availableParallelism()) {
	const reserve = Math.max(2048 * MiB, total * 0.15);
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
