// @harness-uid u_6w2ameg6ow
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { countPlans, listPlans } from './homeTrackerProjection';
import { homeReadStamp } from './homeReadStamp';
import type { HomePlansRead, HomeReadResult } from './homeReads.types';

/** The plans operation: each plan with its state, stage and steps, without its documents. */
export async function readPlans(data: {
	items: () => Promise<TrackerItemRecord[] | null>;
	now: () => number;
}): Promise<HomeReadResult<HomePlansRead>> {
	const items = await data.items();
	if (!items) return { status: 'unavailable' };
	const plans = listPlans(items).map((plan) => ({ ...plan, planning: undefined }));
	return { status: 'ready', ...homeReadStamp(items, data.now()), plans, total: countPlans(items) };
}
