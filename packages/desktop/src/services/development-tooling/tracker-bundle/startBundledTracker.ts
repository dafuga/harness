// @harness-uid u_tba2m5pvzc
import { execFile } from 'node:child_process';
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { TrackerBundleHost, TrackerBundleOutcome } from './TrackerBundleService.types';
import { trackerBundleLayout } from './trackerBundleLayout';
import { TrackerBundleError } from './TrackerBundleError';
import { installBundledTracker } from './installBundledTracker';
import { isTrackerRevision } from './trackerRevisionFloor';
import { trackerLabel } from './trackerBundleLayout';

/** Runs programs for real, never through a shell, and reports their exit status. */
export function systemTrackerHost(): TrackerBundleHost {
	const host: TrackerBundleHost = {
		uid: process.getuid?.() ?? 0,
		isProcessRunning: (pid) => {
			try {
				process.kill(pid, 0);
				return true;
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false;
				throw error;
			}
		},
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

/** Keep the install result available after Finder closes the app's console. */
async function logInstall(
	home: string,
	revision: string | null,
	result: TrackerBundleOutcome | { status: 'failed'; reason: string }
): Promise<void> {
	const { logs } = trackerBundleLayout(home);
	try {
		await mkdir(logs, { recursive: true, mode: 0o700 });
		const line = JSON.stringify({ time: new Date().toISOString(), revision, ...result });
		await appendFile(join(logs, 'tracker-install.log'), line + '\n', { mode: 0o600 });
	} catch (error) {
		console.error('Could not write the Tracker install log.', error);
	}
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
	let revision: string | null = null;
	try {
		const manifest = JSON.parse(await readFile(join(appPath, 'package.json'), 'utf8'));
		if (!isTrackerRevision(manifest.revision)) return { status: 'not-bundled' };
		const nextRevision: string = manifest.revision;
		revision = nextRevision;
		const ancestors: unknown = manifest.trackerAncestors;
		const outcome = await installBundledTracker({
			app: resolve(appPath, '../../..'),
			revision: nextRevision,
			ancestors: Array.isArray(ancestors) ? ancestors.filter(isTrackerRevision) : [],
			home,
			host
		});
		await logInstall(home, revision, outcome);
		return outcome;
	} catch (error) {
		await logInstall(home, revision, {
			status: 'failed',
			reason: TrackerBundleError.describe(error)
		});
		throw error;
	}
}
