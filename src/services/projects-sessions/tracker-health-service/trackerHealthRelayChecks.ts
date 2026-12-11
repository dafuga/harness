// @harness-uid u_kkonryl4vb
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerHealthCheck } from '../TrackerHealthService.types';

const windowSeconds = 5 * 60;
const maxStarts = 5;
const suffix = '.relay-starts';

/** `scripts/tracker-relay.sh` logs each start; a healthy tunnel starts rarely. */
export function trackerHealthRelayChecks(directory: string, now: number): TrackerHealthCheck[] {
	const since = now / 1000 - windowSeconds;
	return readdirSync(directory)
		.filter((file) => file.endsWith(suffix))
		.map((file) => {
			const host = file.slice(0, -suffix.length);
			const starts = readFileSync(join(directory, file), 'utf8')
				.split('\n')
				.filter((line) => Number(line) > since).length;
			return {
				name: `relay_${host}`,
				ok: starts <= maxStarts,
				severity: 'fail',
				detail: `tunnel to ${host} started ${starts} times in 5 minutes`
			};
		});
}
