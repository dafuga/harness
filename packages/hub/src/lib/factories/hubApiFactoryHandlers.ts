import { hubAgentGateway } from './HubAgentGateway';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { HubApiController } from '../../routes/api/[...path]/hub-api-controller/HubApiController';
import { hubRateLimit } from '../../routes/api/[...path]/hubRateLimit';
import { hubRuntime } from '../../routes/api/[...path]/hubRuntime';
import {
	personalStoreFor,
	serveMockOutgoingDrafts,
	servePersonal
} from '../../routes/api/hub-personal/personalApiHandlers';
import { serveSync } from '../../routes/api/sync/syncPolicy';
import { serveFeatureDeliveries } from '../../routes/api/tracker-overview/deliveries/deliveryPolicy';
import {
	overviewSessions,
	serveTrackerOverview
} from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { outgoingGateway } from '../../routes/(projects-sessions)/api/outgoing-drafts/outgoingGateway';
import { serveOutgoingDrafts } from '../../routes/(projects-sessions)/api/outgoing-drafts/serveOutgoingDrafts';
import { protectedTestScope } from './protectedTestScope';
import { failure, relay } from '../../routes/(accounts-access)/api/protected-browser/relay';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

function mergeEnv(platform: App.Platform | undefined): Record<string, unknown> {
	return { ...env, ...platform?.env };
}

function eventHostname(event: HubApiFactoryEvent): string {
	return (event.url ?? new URL(event.request.url)).hostname;
}

/** GatewayServerFactory handler for /api/[...path]. */
export async function serveHubApiGateway({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	const bindings = mergeEnv(platform);
	const config = hubEnvConfig(bindings);
	const limited = await hubRateLimit({
		request,
		db: config.DB,
		secret: config.HARNESS_SESSION_SECRET,
		ip: request.headers.get('CF-Connecting-IP') ?? undefined
	}).catch(() =>
		Response.json(
			{ error: 'unavailable' },
			{
				status: 503,
				headers: { 'cache-control': 'no-store' }
			}
		)
	);
	if (limited) return limited;
	const runtime = hubRuntime(config);
	// A control-only peer must never advertise general project execution.
	if (/^\/api\/projects\/[^/]+\/agent$/.test(new URL(request.url).pathname))
		runtime.agent = hubAgentGateway(bindings.HARNESS_TRACKER_AGENT_GATEWAY, runtime.projectOwnerId);
	return new HubApiController(runtime).handle(request);
}

/** PersonalApiFactory handler for /api/hub-personal. */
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

/** TrackerOverviewFactory handler for /api/tracker-overview. */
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

/** TrackerOverviewFactory handler for /api/tracker-overview/deliveries. */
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

/** OutgoingDraftsFactory handler for /api/outgoing-drafts. */
export function serveOutgoingDraftsRoute(event: HubApiFactoryEvent): Promise<Response> {
	const privateEnv = mergeEnv(event.platform);
	const config = hubEnvConfig(privateEnv);
	const ownerId = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	const sessions = overviewSessions(config);
	const store = personalStoreFor(privateEnv, eventHostname(event));
	if (store) return serveMockOutgoingDrafts(event.request, { ownerId, sessions, store });
	return serveOutgoingDrafts(event.request, {
		ownerId,
		sessions,
		gateway: outgoingGateway(privateEnv.HARNESS_TRACKER_OUTGOING_GATEWAY),
		fetcher: fetch,
		now: Date.now()
	});
}

/** SyncServerFactory handler for /api/sync/v1/[...path]. */
export function serveAccountSyncRoute({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	const config = hubEnvConfig(mergeEnv(platform));
	return serveSync(request, {
		sessions: overviewSessions(config),
		db: config.DB,
		bucket: config.CACHE,
		accounts: config.ACCOUNT_SYNC ?? null,
		now: Date.now()
	});
}

/** ProtectedBrowserFactory handler for /api/protected-browser. */
export async function serveProtectedBrowserRoute({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	try {
		const settings = mergeEnv(platform);
		if (new URL(request.url).searchParams.get('path')?.startsWith('test/'))
			return await protectedTestScope(request, settings);
		const sessions = overviewSessions(hubEnvConfig(settings));
		if (!sessions) return failure(503);
		return await relay(request, await sessions.resolve(request), settings, (url, init) =>
			fetch(url, init)
		);
	} catch {
		return failure(503);
	}
}
