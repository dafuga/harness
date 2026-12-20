import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import { serveSearch } from '../../../lib/factories/SearchServerFactory';
import { createHubSearchIndexStore } from '../../../lib/factories/searchHubAdapter';
import type { HubApiFactoryEvent } from '../../../lib/factories/hubApiFactoryDispatch.types';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';

/** Exported SearchServerFactory handler for `/api/search` (operation: `default`). */
export function handleSearch({ request, platform }: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID ?? '';
	const now = Date.now();
	return serveSearch(request, {
		ownerId,
		sessions: overviewSessions(config),
		index: createHubSearchIndexStore({ bucket: config.CACHE, ownerId, now }),
		latestSourceVersion: 1,
		now
	});
}
