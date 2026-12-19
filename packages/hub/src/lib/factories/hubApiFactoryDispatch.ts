import { handleHome } from '../../routes/api/hub-home/handleHome';
import { handlePush } from '../../routes/api/push/handlePush';
import { handleSpeech } from '../../routes/api/speech/handleSpeech';
import type {
	HubApiFactoryEvent,
	HubApiFactoryHandler,
	HubApiFactoryOperation,
	HubApiFactoryRouteBinding,
	HubWorkerApiFactoryName
} from './hubApiFactoryDispatch.types';
import {
	serveAccountSyncRoute,
	serveHubApiGateway,
	serveHubPersonal,
	serveOutgoingDraftsRoute,
	serveProtectedBrowserRoute,
	serveTrackerDeliveriesRoute,
	serveTrackerOverviewRoute
} from './hubApiFactoryHandlers';
import { serveCloudGrant } from './serveCloudGrant';
import { serveDownloadAsset } from './serveDownloadAsset';
import { serveFeedback } from './serveFeedback';

/** Authoritative route-to-factory manifest used by Explore and route-thinness checks. */
export const HUB_API_FACTORY_BINDINGS: readonly HubApiFactoryRouteBinding[] = [
	{
		factory: 'HubApiGatewayFactory',
		routes: ['/api/[...path]'],
		methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
	},
	{
		factory: 'HomeFactory',
		routes: ['/api/hub-home', '/api/hub-home/chat', '/api/hub-home/design', '/api/hub-home/doc'],
		methods: ['GET', 'POST', 'PUT']
	},
	{
		factory: 'AgentsFactory',
		routes: ['/api/hub-home/agents'],
		methods: ['POST', 'DELETE']
	},
	{
		factory: 'TasksServerFactory',
		routes: ['/api/hub-personal'],
		methods: ['GET', 'POST']
	},
	{
		factory: 'PushNotificationsFactory',
		routes: ['/api/push', '/api/push/sender', '/api/push/subscription'],
		methods: ['GET', 'POST', 'DELETE']
	},
	{
		factory: 'SpeechTranscriptionFactory',
		routes: ['/api/speech'],
		methods: ['GET', 'POST']
	},
	{
		factory: 'TasksServerFactory',
		routes: ['/api/tracker-overview'],
		methods: ['GET', 'PUT']
	},
	{
		factory: 'TasksServerFactory',
		routes: ['/api/tracker-overview/deliveries'],
		methods: ['GET', 'HEAD']
	},
	{
		factory: 'OutgoingDraftsFactory',
		routes: ['/api/outgoing-drafts'],
		methods: ['GET', 'POST']
	},
	{
		factory: 'CloudGrantsFactory',
		routes: ['/api/cloud-grants/[action]'],
		methods: ['POST']
	},
	{
		factory: 'DownloadsFactory',
		routes: ['/downloads/[asset]'],
		methods: ['GET', 'HEAD']
	},
	{
		factory: 'AccountSyncFactory',
		routes: ['/api/sync/v1/[...path]'],
		methods: ['GET', 'POST', 'PUT']
	},
	{
		factory: 'ProtectedBrowserFactory',
		routes: ['/api/protected-browser'],
		methods: ['POST']
	},
	{
		factory: 'FeedbackFactory',
		routes: ['/api/feedback'],
		methods: ['POST']
	},
	{
		factory: 'ExplorerFactory',
		routes: ['/api/explore', '/api/explore/screenshot/[file]'],
		methods: ['GET']
	}
];

const WORKER_HANDLERS: Record<HubWorkerApiFactoryName, HubApiFactoryHandler> = {
	HubApiGatewayFactory: serveHubApiGateway,
	HomeFactory: async (event) => handleHome(event as Parameters<typeof handleHome>[0]),
	AgentsFactory: async (event) => handleHome(event as Parameters<typeof handleHome>[0]),
	TasksServerFactory: serveTrackerOverviewRoute,
	PersonalApiFactory: serveHubPersonal,
	PushNotificationsFactory: (event) =>
		handlePush({ request: event.request, platform: event.platform }),
	SpeechTranscriptionFactory: (event) =>
		handleSpeech({ request: event.request, platform: event.platform }),
	TrackerOverviewFactory: serveTrackerOverviewRoute,
	OutgoingDraftsFactory: serveOutgoingDraftsRoute,
	CloudGrantsFactory: serveCloudGrant,
	DownloadsFactory: (event) =>
		serveDownloadAsset(event, event.request.method === 'HEAD' ? 'HEAD' : 'GET'),
	AccountSyncFactory: serveAccountSyncRoute,
	ProtectedBrowserFactory: serveProtectedBrowserRoute,
	FeedbackFactory: serveFeedback
};

/** Dispatches a SvelteKit API event through its registered Harness factory. */
export async function dispatchHubApiFactory(
	factory: HubWorkerApiFactoryName,
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	if (factory === 'TasksServerFactory') {
		if (operation === 'personal') return serveHubPersonal(event);
		if (operation === 'deliveries') return serveTrackerDeliveriesRoute(event);
		if (operation !== 'default') return new Response(null, { status: 404 });
	}
	if (factory === 'TrackerOverviewFactory' && operation === 'deliveries') {
		return serveTrackerDeliveriesRoute(event);
	}
	if (factory === 'DownloadsFactory' && operation === 'download-get') {
		return serveDownloadAsset(event, 'GET');
	}
	if (factory === 'DownloadsFactory' && operation === 'download-head') {
		return serveDownloadAsset(event, 'HEAD');
	}
	return WORKER_HANDLERS[factory](event);
}

/** Creates a thin bare-bones SvelteKit RequestHandler bound to a registered Harness factory. */
export function createFactoryRouteHandler(
	factory: HubWorkerApiFactoryName,
	operation: HubApiFactoryOperation = 'default'
): HubApiFactoryHandler {
	return (event) => dispatchHubApiFactory(factory, event, operation);
}
