import { homedir } from 'node:os';
import { join } from 'node:path';

/** Resolve the disk-backed Harness tmp/cache root for a home directory. */
export function harnessTmpBase(home = homedir()): string {
	return join(home, '.cache', 'harness-tmp');
}
