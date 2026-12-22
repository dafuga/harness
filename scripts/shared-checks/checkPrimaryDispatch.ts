// @harness-uid u_sbz3zzk4fx
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseTrackerPlacement } from './checkPrimaryHostCapacity';

const tracker = join(homedir(), '.local', 'bin', 'tracker');

export function currentCheckPlacement(memoryMiB?: number, includeUnavailable = false) {
	const demand = memoryMiB ? ['--needs-ram', String(Math.ceil(memoryMiB / 1024))] : [];
	const placement = spawnSync(tracker, ['place', '--kind', 'build', ...demand, '--json'], {
		encoding: 'utf8',
		timeout: 2_500,
		maxBuffer: 64 * 1024,
		stdio: ['ignore', 'pipe', 'ignore']
	});
	if (placement.status !== 0) return undefined;
	const parsed = parseTrackerPlacement(placement.stdout);
	if (
		!parsed?.ranked.every(
			(row) =>
				row &&
				typeof row.node === 'string' &&
				typeof row.fits === 'boolean' &&
				Array.isArray(row.reasons)
		)
	)
		return undefined;
	return includeUnavailable
		? parsed
		: { ...parsed, ranked: parsed.ranked.filter((row) => row.status === 'ok') };
}
