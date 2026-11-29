// @harness-uid u_564zswye2f
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { TrackerProvider } from '../../../utils/agents-providers/parseTrackerModelSpec.types';

const freshness = 10 * 60_000;
const reading = z.tuple([z.int().nonnegative(), z.number().min(0).max(100)]);

/** Read only the locally published timestamp and percent, with no account information. */
export function trackerQuotaRemaining(
	provider: TrackerProvider,
	now: number,
	directory: string = join(homedir(), '.cache', 'harness', 'tracker-quota')
): number | null {
	const path = join(directory, `${provider}.json`);
	try {
		const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
		try {
			const stat = fstatSync(fd);
			if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mode & 0o077 || stat.size > 160)
				return null;
			const [at, percent] = reading.parse(JSON.parse(readFileSync(fd, 'utf8')));
			const age = now - at;
			return age >= 0 && age < freshness ? percent : null;
		} finally {
			closeSync(fd);
		}
	} catch {
		return null;
	}
}
