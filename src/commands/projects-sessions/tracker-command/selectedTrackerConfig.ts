// @harness-uid u_r7qgepnoax
import { lstatSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function selectedTrackerConfig(): string | undefined {
	if (process.env.HARNESS_TRACKER_CONFIG !== undefined) return process.env.HARNESS_TRACKER_CONFIG;
	const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
	const path = join(configHome, 'harness', 'tracker.json');
	try {
		lstatSync(path);
		return path;
	} catch (error) {
		if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
		return path;
	}
}
