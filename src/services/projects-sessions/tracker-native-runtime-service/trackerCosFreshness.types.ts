// @harness-uid u_bl6xl2h4a3
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** The Chief of Staff queue after stale session messages are taken out of it. */
export interface TrackerCosInboxQueue {
	/** Alerts that may still be sent. A carrier holds its count, queue time and other items. */
	open: TrackerWatchdogAlert[];
	/** Waiting messages that will never be sent. */
	retired: TrackerWatchdogAlert[];
	/** Waiting messages that are delivered when their carrier is: older ones, or the same text. */
	folded: { carrier: TrackerWatchdogAlert; older: TrackerWatchdogAlert[] }[];
}

/** Each carrier's fold, by the carrier's alert ID. */
export type TrackerCosFolds = Map<string, TrackerCosInboxQueue['folded'][number]>;
