// @harness-uid u_53tyfc5bax
import { runTrackerHostCommand } from '../../../adapters/projects-sessions/tracker-host-process-adapter/trackerHostCommand';

/** Kill and start the managed Tracker service, which also replaces a hung process. */
export async function restartTrackerService(
	platform: string,
	uid: number,
	run: typeof runTrackerHostCommand = runTrackerHostCommand
): Promise<boolean> {
	const signal = AbortSignal.timeout(45_000);
	try {
		const { code } =
			platform === 'darwin'
				? await run(
						'/bin/launchctl',
						['kickstart', '-k', `gui/${uid}/local.harness.tracker`],
						signal
					)
				: await run(
						'/usr/bin/systemctl',
						['--user', 'restart', 'harness-tracker.service'],
						signal,
						{
							environment: { XDG_RUNTIME_DIR: `/run/user/${uid}` }
						}
					);
		return code === 0;
	} catch {
		return false;
	}
}
