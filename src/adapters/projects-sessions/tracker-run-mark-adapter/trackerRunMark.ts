// @harness-uid u_fyf7e7kyi5
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Mark this Tracker run as deploying or merging while the work runs, so nothing pauses it.
 * Outside a managed run there is nothing to mark. A mark left by a dead process does not count.
 */
export function withTrackerRunMark<T>(
	work: () => Promise<T>,
	environment: Readonly<Record<string, string | undefined>> = process.env
): Promise<T> {
	const hygiene = environment.HARNESS_TRACKER_HYGIENE;
	return hygiene ? marked(join(dirname(hygiene), 'busy'), work) : work();
}

let marks = 0;

/** Failing to mark stops the work: an unmarked merge could be interrupted. */
async function marked<T>(directory: string, work: () => Promise<T>): Promise<T> {
	const path = join(directory, `${process.pid}-${(marks += 1)}`);
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	writeFileSync(path, '', { mode: 0o600 });
	return work().finally(() => rmSync(path, { force: true }));
}
