import { freemem, totalmem, availableParallelism } from 'node:os';
const MiB = 1024 * 1024;
export function contextLimit(free = freemem(), total = totalmem(), cpu = availableParallelism()) {
	const reserve = Math.max(2048 * MiB, total * 0.15);
	return Math.max(1, Math.min(cpu - 1, Math.floor((free - reserve) / (320 * MiB))));
}
