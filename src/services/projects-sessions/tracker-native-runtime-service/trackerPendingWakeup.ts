// @harness-uid u_bl6xl2h4a3
import type { WatchdogPane } from '../WatchdogPaneService.types';
import { sampleTrackerContexts } from './trackerWatchdogContext';

/** How long a due wakeup may take to start its turn before the session counts as idle. */
const wakeupGrace = 5 * 60_000;

export type TrackerWakeupCheck = (pane: WatchdogPane) => Promise<boolean>;

/**
 * A session waiting on its own ScheduleWakeup is not idle. The transcript is read when the
 * watchdog is about to act, so a wakeup scheduled since the last context sample still counts.
 */
export function trackerPendingWakeup(
	roots: readonly string[],
	now: number,
	signal: AbortSignal
): TrackerWakeupCheck {
	return async (pane) => {
		const unsampled = { ...pane, contextTokens: undefined };
		const [{ wakeupAt }] = await sampleTrackerContexts([unsampled], roots, signal);
		return wakeupAt !== undefined && now < wakeupAt + wakeupGrace;
	};
}
