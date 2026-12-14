// @harness-uid u_f7d3qvfeig
import { readTrackerList } from '../project-overview/projectOverviewTracker';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { shownItems } from './shownItems';

/** The items that can hold the Chief of Staff chat. Null when the Tracker could not be read. */
export async function readShownChat(fetcher: typeof fetch): Promise<TrackerItemRecord[] | null> {
	const items = await readTrackerList(fetcher, 'chiefChat').catch(() => null);
	return items && shownItems(items);
}
