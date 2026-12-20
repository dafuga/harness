// @harness-uid u_bl6xl2h4a3
import type { TrackerHostEffects } from './nativeTrackerHostEffects.types';
import type { WatchdogConfig } from './trackerHostWatchdogConfig.types';

/**
 * A computer that launches managed tmux sessions watches its own panes, so a context handoff,
 * idle check or answer delivery never waits for Chief of Staff. Explicit pane watchdogs win.
 */
export function trackerHostWatchdogConfig(
	hostEffects?: Pick<TrackerHostEffects, 'watchdog' | 'launch'>
): WatchdogConfig | undefined {
	const watchdog = hostEffects?.watchdog;
	if (watchdog && ('tmux' in watchdog || 'driver' in watchdog)) return watchdog;
	const launch = hostEffects?.launch;
	if (!launch || !('managed' in launch)) return watchdog;
	const { tmux } = launch.managed;
	return watchdog?.transcriptRoots ? { tmux, transcriptRoots: watchdog.transcriptRoots } : { tmux };
}
