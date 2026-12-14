// @harness-uid u_yow7xqdsgm
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import type { HomeReadStamp } from './homeReads.types';

/** @pure When a computer read its Tracker, and the newest change among the items it read. */
export function homeReadStamp(items: TrackerItemRecord[], now: number): HomeReadStamp {
	const newest = items.reduce((time, item) => Math.max(time, Date.parse(item.updated_at)), 0);
	return { readAt: new Date(now).toISOString(), changedAt: new Date(newest).toISOString() };
}
