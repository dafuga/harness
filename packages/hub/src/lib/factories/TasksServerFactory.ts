import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { personalStoreFor, servePersonal } from '../../routes/api/hub-personal/personalApiHandlers';
import { serveFeatureDeliveries } from '../../routes/api/tracker-overview/deliveries/deliveryPolicy';
import {
	overviewSessions,
	serveTrackerOverview
} from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { eventHostname, mergeEnv } from './hubApiFactoryHandlers';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

/** TasksServerFactory handler for /api/hub-personal. */
export function serveHubPersonal(event: HubApiFactoryEvent): Promise<Response> {
	const privateEnv = mergeEnv(event.platform);
	const config = hubEnvConfig(privateEnv);
	return servePersonal(event.request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		store: personalStoreFor(privateEnv, eventHostname(event)),
		allowLiveFallback: true
	});
}

/** TasksServerFactory handler for /api/tracker-overview. */
export function serveTrackerOverviewRoute({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig(mergeEnv(platform));
	return serveTrackerOverview(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID || undefined,
		sessions: overviewSessions(config),
		bucket: config.CACHE,
		now: Date.now()
	});
}

/** TasksServerFactory handler for /api/tracker-overview/deliveries. */
export function serveTrackerDeliveriesRoute({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig(mergeEnv(platform));
	return serveFeatureDeliveries(request, {
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		sessions: overviewSessions(config),
		bucket: config.EVIDENCE
	});
}
