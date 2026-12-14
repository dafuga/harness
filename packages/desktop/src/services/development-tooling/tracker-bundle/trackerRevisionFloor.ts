// @harness-uid u_o7wjd42x5c
import { readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export function isTrackerRevision(value: unknown): value is string {
	return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value);
}

/** Missing executables do not set a floor. Existing executables need a recorded source commit. */
export async function trackerSourceRevision(
	executable: string
): Promise<string | null | undefined> {
	let resolved: string;
	try {
		resolved = await realpath(executable);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
		throw error;
	}
	let revision: string;
	try {
		revision = (await readFile(join(dirname(resolved), 'SOURCE_COMMIT'), 'utf8')).trim();
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
	return isTrackerRevision(revision) ? revision : null;
}

/** A release can replace Tracker only if it contains every installed source revision. */
export async function trackerFloorRefusal(
	executables: readonly string[],
	revision: string,
	ancestors: readonly string[] = []
): Promise<string | null> {
	const compatible = new Set([revision, ...ancestors]);
	for (const executable of new Set(executables)) {
		const installed = await trackerSourceRevision(executable);
		if (installed === null) return 'The installed Tracker source revision could not be verified.';
		if (installed !== undefined && !compatible.has(installed))
			return `The candidate does not contain installed Tracker revision ${installed}.`;
	}
	return null;
}
