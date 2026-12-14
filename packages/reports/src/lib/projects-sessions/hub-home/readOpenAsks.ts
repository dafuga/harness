// @harness-uid u_rsegqjirdj
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { homeOpenAsksRead } from './homeOpenAsks';
import type { HomeOpenAsksRead, HomeReadResult } from './homeReads.types';

/** The open-questions operation: the questions waiting for an answer, and nothing else. */
export async function readOpenAsks(data: {
	items: () => Promise<TrackerItemRecord[] | null>;
	now: () => number;
}): Promise<HomeReadResult<HomeOpenAsksRead>> {
	const items = await data.items();
	return items
		? { status: 'ready', ...homeOpenAsksRead(items, data.now()) }
		: { status: 'unavailable' };
}
