// @harness-uid u_p43nh5e4yc
import { createHubHomePublisher } from './createHubHomePublisher';
import { liveQuotaSources } from './liveQuotaSources';
import type { TrackerOverviewFactoryInput } from './TrackerOverviewPublisher.types';
import { TrackerOverviewPublisher } from './TrackerOverviewPublisher';
import { projectOverviewSnapshot } from '$reports/lib/projects-sessions/project-overview/projectOverviewSnapshot';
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
	const read = input.read;
	const home = input.env.HARNESS_HUB_HOME_PUBLISH === '1';
	return new TrackerOverviewPublisher({
		authority: input.authority,
		ownerActorId,
		// The full local list needs the same budget as Home, within a 20-second flight.
		read: async (sources, now) => {
			if (read) return read();
			if (!home) return readProjectOverview(fetch, now, 8000);
			// Home tolerates future statuses. Keep the standalone overview's stricter admission.
			if (!sources || sources.items.some((item) => item.unknownStatus))
				return { status: 'unavailable' };
			return projectOverviewSnapshot(sources, now);
		},
		publishHome: home
			? createHubHomePublisher(input.env.HARNESS_HUB_HOME_PROVIDER_FILE, liveQuotaSources())
			: undefined
	});
}
