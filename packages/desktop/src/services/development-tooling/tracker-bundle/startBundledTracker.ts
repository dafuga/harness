// @harness-uid u_tba2m5pvzc
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { TrackerBundleHost, TrackerBundleOutcome } from './TrackerBundleService.types';
import { installBundledTracker } from './installBundledTracker';
import { isTrackerRevision } from './trackerRevisionFloor';
import { trackerLabel } from './trackerBundleLayout';
import { TrackerBundleError } from './TrackerBundleError';

/** Runs programs for real, never through a shell, and reports their exit status. */
export function systemTrackerHost(): TrackerBundleHost {
	const host: TrackerBundleHost = {
		uid: process.getuid?.() ?? 0,
		sleep: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
		run: (file, args, env) =>
			new Promise((done) => {
				execFile(
					file,
					args,
					{ env: env ? { ...process.env, ...env } : process.env, timeout: 60_000 },
					(error, stdout) => {
						const status = typeof error?.code === 'number' ? error.code : Number(error !== null);
						done({ status, stdout });
					}
				);
			})
	};
	host.activeExecutable = async () => {
		const result = await host.run('/bin/launchctl', ['print', `gui/${host.uid}/${trackerLabel}`]);
		if (result.status === 113) return null;
		const executable = /^\s*program = (.+)$/m.exec(result.stdout)?.[1]?.trim();
		if (result.status !== 0 || !executable)
			throw new TrackerBundleError('Could not read the loaded Tracker launch program.');
		return executable;
	};
	return host;
}

/**
 * Called once when the packaged Mac app starts. `appPath` is Electron's app path inside the
 * bundle (`Harness.app/Contents/Resources/app`). A development run has no bundled executable
 * and does nothing.
 */
export async function startBundledTracker(
	appPath: string,
	home: string,
	host: TrackerBundleHost = systemTrackerHost()
): Promise<TrackerBundleOutcome> {
	const manifest = JSON.parse(await readFile(join(appPath, 'package.json'), 'utf8'));
	const revision: unknown = manifest.revision;
	if (!isTrackerRevision(revision)) return { status: 'not-bundled' };
	const ancestors: unknown = manifest.trackerAncestors;
	return installBundledTracker({
		app: resolve(appPath, '../../..'),
		revision,
		ancestors: Array.isArray(ancestors) ? ancestors.filter(isTrackerRevision) : [],
		home,
		host
	});
}
