// @harness-uid u_aixdifoe34
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { homeReminderList } from './homeReminders';
import { homeReadStamp } from './homeReadStamp';
import type { HomeRemindersRead, HomeReadResult } from './homeReads.types';

/** The reminders operation: upcoming and overdue ones, personal ones included, soonest first. */
export async function readReminders(data: {
	items: () => Promise<TrackerItemRecord[] | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeRemindersRead>> {
	const items = await data.items();
	if (!items) return { status: 'unavailable' };
	const now = data.now();
	const { reminders, total } = homeReminderList(items, now);
	return { status: 'ready', ...homeReadStamp(items, now), reminders, total };
}
