// @harness-uid u_p43nh5e4yc
import { createHubHomePublisher } from './createHubHomePublisher';
import { liveQuotaSources } from './liveQuotaSources';
import type { TrackerOverviewFactoryInput } from './TrackerOverviewPublisher.types';
import { TrackerOverviewPublisher } from './TrackerOverviewPublisher';
import { readProjectOverview } from '$reports/lib/projects-sessions/project-overview/readProjectOverview';

/**
 * The background publisher when it is opted in and a verified Hub connection exists; otherwise
 * null. The default read is the shared fixed local tracker GET.
 */
export function createTrackerOverviewPublisher(
	input: TrackerOverviewFactoryInput
): TrackerOverviewPublisher | null {
	const ownerActorId = input.env.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim();
	if (!input.authority || input.env.HARNESS_TRACKER_OVERVIEW_PUBLISH !== '1' || !ownerActorId)
		return null;
	const publisher = new TrackerOverviewPublisher({
		authority: input.authority,
		ownerActorId,
		// The full local list needs the same budget as Home, within a 20-second flight.
		read: input.read ?? (() => readProjectOverview(fetch, Date.now(), 8000)),
		publishHome:
			input.env.HARNESS_HUB_HOME_PUBLISH === '1'
				? createHubHomePublisher(input.env.HARNESS_HUB_HOME_PROVIDER_FILE, liveQuotaSources())
				: undefined
	});
	return publisher;
}
