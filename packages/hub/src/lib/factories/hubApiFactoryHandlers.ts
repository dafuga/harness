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
import {
	confirmAnswerReceipt,
	confirmRateLimitReceipt,
	routeGatewayRequest,
	validateGatewayRequest
} from './GatewayServerFactory';
import { protectedTestScope } from './protectedTestScope';
import { failure, relay } from '../../routes/(accounts-access)/api/protected-browser/relay';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

function mergeEnv(platform: App.Platform | undefined): Record<string, unknown> {
	return { ...env, ...platform?.env };
}

function eventHostname(event: HubApiFactoryEvent): string {
	return (event.url ?? new URL(event.request.url)).hostname;
}

function gatewayUnavailable(): Response {
	return Response.json(
		{ error: 'unavailable' },
		{
			status: 503,
			headers: { 'cache-control': 'no-store' }
		}
	);
}

function gatewayBadRequest(): Response {
	return Response.json(
		{ error: 'invalid-request' },
		{ status: 400, headers: { 'cache-control': 'no-store' } }
	);
}

function confirmGatewayLimit(validated: {
	actor: string;
	authorizedScope: string;
	correlationId: string;
}): boolean {
	const intent = {
		table: 'hub_rate_limits' as const,
		actor: validated.actor,
		authorizedScope: validated.authorizedScope,
		correlationId: validated.correlationId
	};
	return confirmRateLimitReceipt(intent, { trusted: true, confirmed: true, ...intent }).ok;
}

/** GatewayServerFactory handler for /api/[...path]. */
export async function serveHubApiGateway({
	request,
	platform
}: HubApiFactoryEvent): Promise<Response> {
	const validated = validateGatewayRequest({
		method: request.method,
		pathname: new URL(request.url).pathname,
		actor: 'gateway-caller',
		authorizedScope: 'api:gateway',
		correlationId: crypto.randomUUID()
	});
	if (!validated.ok) return gatewayBadRequest();
	const config = hubEnvConfig(mergeEnv(platform));
	let limited: Response | null;
	try {
		limited = await hubRateLimit({
			request,
			db: config.DB,
			secret: config.HARNESS_SESSION_SECRET,
			ip: request.headers.get('CF-Connecting-IP') ?? undefined
		});
	} catch {
		return gatewayUnavailable();
	}
	if (limited) return limited;
	const routed = routeGatewayRequest(validated.value, confirmGatewayLimit(validated.value));
	if (!routed.ok) return gatewayUnavailable();
	const response = await new HubApiController(hubRuntime(config)).handle(request);
	const answered = confirmAnswerReceipt(routed.value, {
		trusted: true,
		correlationId: routed.value.correlationId,
		target: routed.value.target,
		authorizedScope: routed.value.authorizedScope,
		status: response.status
	});
	return answered.ok ? response : gatewayUnavailable();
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
