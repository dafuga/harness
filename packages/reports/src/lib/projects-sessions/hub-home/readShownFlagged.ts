// @harness-uid u_by4nz37ul2
import { trackerPersonalAgent } from '../../../../../../src/utils/projects-sessions/trackerUnattendedHold';
import { readFlaggedItems } from '../project-overview/projectOverviewTracker';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { visibleTrackerItems } from './homeTrackerProjection';

/**
 * The items with an open flag that the Hub may show: never a deleted, sensitive, ignored or
 * personal one. Null when this computer's Tracker could not be read.
 */
export async function readShownFlagged(fetcher: typeof fetch): Promise<TrackerItemRecord[] | null> {
	const items = await readFlaggedItems(fetcher).catch(() => null);
	return (
		items && visibleTrackerItems({ items }).filter((item) => !trackerPersonalAgent(item.agent))
	);
}
