// @harness-uid u_bl6xl2h4a3
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** The Chief of Staff queue after stale session messages are taken out of it. */
export interface TrackerCosInboxQueue {
	/** Alerts that may still be sent. A carrier holds its item's count and queue time. */
	open: TrackerWatchdogAlert[];
	/** Waiting messages that will never be sent. */
	retired: TrackerWatchdogAlert[];
	/** Older waiting messages that are delivered when their carrier is. */
	folded: { carrier: TrackerWatchdogAlert; older: TrackerWatchdogAlert[] }[];
}
