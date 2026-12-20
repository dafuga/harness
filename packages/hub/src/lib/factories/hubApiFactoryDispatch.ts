import { serveTimelines } from './TimelinesServerFactory';
import { serveChat } from './chatServerFactory';
import { handleHome } from '../../routes/api/hub-home/handleHome';
import { servePrototypes } from '../../routes/api/prototypes/servePrototypes';
import { handleSchedules } from './SchedulesServerFactory';
import { handleQuota } from './QuotaServerFactory';
import { handlePush } from '../../routes/api/push/handlePush';
import { handleSpeech } from '../../routes/api/speech/handleSpeech';
import type {
	HubApiFactoryEvent,
	LegacyServerFactoryName,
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
import { handleAppsOperation } from '../../routes/api/projects/[project]/apps/serveApps';

/** Authoritative route-to-factory manifest used by Explore and route-thinness checks. */
export const HUB_API_FACTORY_BINDINGS: readonly HubApiFactoryRouteBinding[] = [
	{
		factory: 'GatewayServerFactory',
		routes: ['/api/[...path]'],
		methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
	},
	{
		factory: 'TimelinesServerFactory',
		routes: [
			'/api/timelines/[design]',
			'/api/timelines/[design]/play',
			'/api/timelines/[design]/compare'
		],
		methods: ['GET']
	},
	{
		factory: 'PrototypesServerFactory',
		routes: ['/api/prototypes/[plan]'],
		methods: ['GET', 'POST']
	},
	{ factory: 'SchedulesServerFactory', routes: ['/api/schedules'], methods: ['GET'] },
	{ factory: 'QuotaServerFactory', routes: ['/api/quota'], methods: ['GET'] },
	{
		factory: 'HomeFactory',
		routes: ['/api/hub-home', '/api/hub-home/design', '/api/hub-home/doc'],
		methods: ['GET', 'POST', 'PUT']
	},
	{
		factory: 'ChatServerFactory',
		routes: ['/api/hub-home/chat'],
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
		factory: 'SpeechServerFactory',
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
		factory: 'MessagesServerFactory',
		routes: ['/api/outgoing-drafts'],
		methods: ['GET', 'POST']
	},
	{
		factory: 'VaultServerFactory',
		routes: ['/api/cloud-grants/[action]'],
		methods: ['POST']
	},
	{
		factory: 'DownloadsServerFactory',
		routes: ['/downloads/[asset]'],
		methods: ['GET', 'HEAD']
	},
	{
		factory: 'SyncServerFactory',
		routes: ['/api/sync/v1/[...path]'],
		methods: ['GET', 'POST', 'PUT']
	},
	{
		factory: 'SecureBrowserServerFactory',
		routes: ['/api/protected-browser'],
		methods: ['POST']
	},
	{
		factory: 'FeedbackServerFactory',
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
	GatewayServerFactory: serveHubApiGateway,
	PrototypesServerFactory: servePrototypes,
	SchedulesServerFactory: handleSchedules,
	QuotaServerFactory: handleQuota,
	HomeFactory: async (event) => handleHome(event as Parameters<typeof handleHome>[0]),
	ChatServerFactory: serveChat,
	TimelinesServerFactory: serveTimelines,
	AgentsFactory: async (event) => handleHome(event as Parameters<typeof handleHome>[0]),
	TasksServerFactory: serveTrackerOverviewRoute,
	PersonalApiFactory: serveHubPersonal,
	PushNotificationsFactory: (event) =>
		handlePush({ request: event.request, platform: event.platform }),
	SpeechServerFactory: (event) =>
		handleSpeech({ request: event.request, platform: event.platform }),
	TrackerOverviewFactory: serveTrackerOverviewRoute,
	MessagesServerFactory: serveOutgoingDraftsRoute,
	VaultServerFactory: serveCloudGrant,
	DownloadsServerFactory: serveDownloadAsset,
	SyncServerFactory: serveAccountSyncRoute,
	SecureBrowserServerFactory: serveProtectedBrowserRoute,
	FeedbackServerFactory: serveFeedback,
	AppsServerFactory: handleAppsOperation
};

const priorNames: Record<LegacyServerFactoryName, HubWorkerApiFactoryName> = {
	HubApiGatewayFactory: 'GatewayServerFactory',
	AccountSyncFactory: 'SyncServerFactory',
	DownloadsFactory: 'DownloadsServerFactory',
	CloudGrantsFactory: 'VaultServerFactory',
	OutgoingDraftsFactory: 'MessagesServerFactory',
	ProtectedBrowserFactory: 'SecureBrowserServerFactory',
	SpeechTranscriptionFactory: 'SpeechServerFactory'
};
function currentName(name: HubWorkerApiFactoryName | LegacyServerFactoryName) {
	return Object.hasOwn(priorNames, name)
		? priorNames[name as LegacyServerFactoryName]
		: (name as HubWorkerApiFactoryName);
}

function taskOperation(event: HubApiFactoryEvent, operation: HubApiFactoryOperation) {
	if (operation === 'personal') return serveHubPersonal(event);
	if (operation === 'deliveries') return serveTrackerDeliveriesRoute(event);
	if (operation === 'default') return WORKER_HANDLERS.TasksServerFactory(event);
	return new Response(null, { status: 404 });
}

function downloadOperation(event: HubApiFactoryEvent, operation: HubApiFactoryOperation) {
	if (operation === 'download-get') return serveDownloadAsset(event, 'GET');
	if (operation === 'download-head') return serveDownloadAsset(event, 'HEAD');
	if (operation === 'default') return WORKER_HANDLERS.DownloadsServerFactory(event);
	return new Response(null, { status: 404 });
}

/** Dispatches a SvelteKit API event through its registered Harness factory. */
export async function dispatchHubApiFactory(
	factory: HubWorkerApiFactoryName | LegacyServerFactoryName,
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	if (factory === 'TasksServerFactory') return taskOperation(event, operation);
	if (factory === 'AppsServerFactory') return handleAppsOperation(event, operation);
	if (factory === 'TrackerOverviewFactory' && operation === 'deliveries') {
		return serveTrackerDeliveriesRoute(event);
	}
	const name = currentName(factory);
	if (name === 'DownloadsServerFactory') return downloadOperation(event, operation);
	if (
		(name === 'GatewayServerFactory' || name === 'SyncServerFactory') &&
		operation !== 'default'
	) {
		return new Response(null, { status: 404 });
	}
	return WORKER_HANDLERS[name](event);
}

/** Creates a thin bare-bones SvelteKit RequestHandler bound to a registered Harness factory. */
export function createFactoryRouteHandler(
	factory: HubWorkerApiFactoryName | LegacyServerFactoryName,
	operation: HubApiFactoryOperation = 'default'
): HubApiFactoryHandler {
	return (event) => dispatchHubApiFactory(factory, event, operation);
}
