// @harness-uid u_tq7hii5axv
import { readTrackerActivity, readTrackerItem } from '../project-overview/projectOverviewTracker';
import { TrackerReadError } from '../project-overview/TrackerReadError';
import type { TrackerSources } from '../project-overview/projectOverviewTracker.types';
import { shownItems } from './shownItems';

/**
 * One task the Hub may show with the runs and computers behind it; no items when there is none.
 * Null when this computer's Tracker could not be read.
 */
export async function readShownTask(
	fetcher: typeof fetch,
	itemId: string
): Promise<TrackerSources | null> {
	try {
		const [item, activity] = await Promise.all([
			readTrackerItem(fetcher, itemId).catch(missing),
			readTrackerActivity(fetcher)
		]);
		return { ...activity, items: item ? shownItems([item]) : [] };
	} catch {
		return null;
	}
}

function missing(cause: unknown): null {
	if (cause instanceof TrackerReadError && cause.status === 404) return null;
	throw cause;
}
