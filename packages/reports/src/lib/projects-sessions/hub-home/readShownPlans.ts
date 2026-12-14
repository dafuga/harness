// @harness-uid u_uhhljjcz5j
import { readTrackerList, readTrackerSteps } from '../project-overview/projectOverviewTracker';
import type { TrackerItemRecord } from '../project-overview/projectOverviewTracker.types';
import { shownItems } from './shownItems';

/**
 * The plans the Hub may show, each followed by its own steps. Null when this computer's Tracker
 * could not be read.
 */
export async function readShownPlans(fetcher: typeof fetch): Promise<TrackerItemRecord[] | null> {
	try {
		const plans = shownItems(await readTrackerList(fetcher, 'plans'));
		const steps = await Promise.all(plans.map((plan) => readTrackerSteps(fetcher, plan.id)));
		const items = [...plans, ...shownItems(steps.flat())];
		// A plan can be a step of another plan, and is then read twice.
		return [...new Map(items.map((item) => [item.id, item])).values()];
	} catch {
		return null;
	}
}
