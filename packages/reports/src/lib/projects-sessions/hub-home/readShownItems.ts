import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import { readTrackerItems } from '../project-overview/projectOverviewTracker';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { visibleTrackerItems } from './homeTrackerProjection';

/** Every item the owner may see, personal reminders included. Null when the Tracker is unreadable. */
export async function readVisibleItems(fetcher: typeof fetch): Promise<TrackerItemRecord[] | null> {
	const items = await readTrackerItems(fetcher).catch(() => null);
	return items && visibleTrackerItems({ items });
}

/**
 * The Tracker items the Hub may show: never a deleted, sensitive, ignored or personal one. Null
 * when this computer's Tracker could not be read.
 */
export async function readShownItems(fetcher: typeof fetch): Promise<TrackerItemRecord[] | null> {
	const items = await readVisibleItems(fetcher);
	return items && items.filter((item) => !trackerPersonalAgent(item.agent));
}
