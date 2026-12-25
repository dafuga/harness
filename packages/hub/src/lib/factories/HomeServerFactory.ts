import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { outgoingGateway } from '../../routes/(projects-sessions)/api/outgoing-drafts/outgoingGateway';
import { hubRuntime } from '../../routes/api/[...path]/hubRuntime';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';
import { serveHubHome } from '../../routes/api/hub-home/homePolicy';

/** HomeServerFactory handler for /api/hub-home and its design and doc reads. */
export const handleHome = (event: HubApiFactoryEvent): Promise<Response> => {
	const { request, platform, fetch: localFetch } = event;
	const privateEnv: Record<string, unknown> = { ...env, ...platform?.env };
	const config = hubEnvConfig(privateEnv);
	return serveHubHome(request, {
		localFetch,
		ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
		outgoingDrafts: Boolean(outgoingGateway(privateEnv.HARNESS_TRACKER_OUTGOING_GATEWAY)),
		sessions: overviewSessions(config),
		bucket: config.CACHE,
		db: config.DB,
		accounts: config.ACCOUNT_SYNC ?? null,
		now: Date.now(),
		projects: () => hubRuntime(config),
		loadDocument: (actor, repo, commit, path) =>
			hubRuntime(config).connect().projection.attachedDocument(actor, repo, commit, path),
		loadDesign: (actor, repo, commit, name) =>
			hubRuntime(config).connect().projection.attachedCanvas(actor, repo, commit, name)
	});
};
