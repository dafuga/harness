// @harness-uid u_xnba4b7g5r
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { cosChatItem, homeThreadMessages } from './homeTrackerThread';
import { homeReadStamp } from './homeReadStamp';
import type { HomeChiefMessagesRead, HomeReadResult } from './homeReads.types';

/** The Chief of Staff chat operation: the last messages with their receipts and replies. */
export async function readChiefMessages(data: {
	items: () => Promise<TrackerItemRecord[] | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeChiefMessagesRead>> {
	const items = await data.items();
	if (!items) return { status: 'unavailable' };
	const messages = homeThreadMessages(cosChatItem(items)?.notes_log);
	return { status: 'ready', ...homeReadStamp(items, data.now()), messages };
}
