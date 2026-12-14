// @harness-uid u_hbkhr2fveb
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';

export interface SharedSources {
	/** Null when this computer's Tracker could not be read. */
	read: () => Promise<TrackerSources | null>;
	/** Makes the next read a new one, after this computer wrote to the Tracker. */
	expire: () => void;
}
