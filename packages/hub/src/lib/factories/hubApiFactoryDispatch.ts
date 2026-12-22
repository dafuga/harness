import { catalogRoutes } from './serveExploreApi';
import { createFactoryRouteHandler as mapRoute } from './WayfinderMapServer';
import { handleComputers, handleComputerMode } from './ComputersServerFactory';
import { serveTimelines } from './TimelinesServerFactory';
import { serveChat } from './chatServerFactory';
import { handleRunControl } from './AgentsServerFactory.control';
import { handleHome } from './HomeServerFactory';
import { servePrototypes } from '../../routes/api/prototypes/servePrototypes';
import { handleSchedules } from './SchedulesServerFactory';
import { handleQuota } from './QuotaServerFactory';
import { handleSearch } from '../../routes/api/search/handleSearch';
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
	serveOutgoingDraftsRoute,
	serveProtectedBrowserRoute
} from './hubApiFactoryHandlers';
import {
	serveHubPersonal,
	serveTrackerDeliveriesRoute,
	serveTrackerOverviewRoute
} from './TasksServerFactory';
import { serveCloudGrant } from './serveCloudGrant';
import { serveDownloadAsset } from './serveDownloadAsset';
import { serveFeedback } from './serveFeedback';
import { handleAppsOperation } from '../../routes/api/projects/[project]/apps/serveApps';
import { handleCommentsOperation } from '../../routes/api/projects/[project]/comments/serveComments';
import { handlePlatformsOperation } from '../../routes/api/projects/[project]/platforms/servePlatforms';
const bind = (
	factory: HubApiFactoryRouteBinding['factory'],
	routes: readonly string[],
	methods: readonly string[]
): HubApiFactoryRouteBinding => ({ factory, routes, methods });
/** Authoritative route-to-factory manifest used by Explore and route-thinness checks. */
export const HUB_API_FACTORY_BINDINGS: readonly HubApiFactoryRouteBinding[] = [
	bind('ComputersServerFactory', ['/api/computers'], ['GET']),
	bind('ComputersServerFactory', ['/api/computers/[id]/mode'], ['POST']),
	bind(
		'AppsServerFactory',
		['/api/projects/[project]/apps', '/api/projects/[project]/apps/builds'],
		['GET']
	),
	bind(
		'AppsServerFactory',
		[
			'/api/projects/[project]/apps/builds/[version]/open',
			'/api/projects/[project]/apps/[env]/open',
			'/api/projects/[project]/apps/[env]/start',
			'/api/projects/[project]/apps/[env]/release'
		],
		['POST']
	),
	bind('GatewayServerFactory', ['/api/[...path]'], ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
	bind(
		'TimelinesServerFactory',
		['/api/timelines/[design]', '/api/timelines/[design]/play', '/api/timelines/[design]/compare'],
		['GET']
	),
	bind('PrototypesServerFactory', ['/api/prototypes/[plan]'], ['GET', 'POST']),
	bind('SchedulesServerFactory', ['/api/schedules'], ['GET']),
	bind('QuotaServerFactory', ['/api/quota'], ['GET']),
	bind('PlansServerFactory', ['/api/maps/[task]'], ['GET']),
	bind(
		'PlansServerFactory',
		['/api/maps/[task]/approve', '/api/maps/[task]/tickets/[id]/answer'],
		['POST']
	),
	bind('SearchServerFactory', ['/api/search'], ['GET']),
	bind(
		'HomeServerFactory',
		['/api/hub-home', '/api/hub-home/design', '/api/hub-home/doc'],
		['GET', 'POST', 'PUT']
	),
	bind('ChatServerFactory', ['/api/hub-home/chat'], ['GET', 'POST', 'PUT']),
	bind('AgentsServerFactory', ['/api/hub-home/agents'], ['POST', 'DELETE']),
	bind('AgentsServerFactory', ['/api/runs/[id]/pause', '/api/runs/[id]/resume'], ['POST']),
	bind('TasksServerFactory', ['/api/hub-personal'], ['GET', 'POST']),
	bind(
		'NotificationsServerFactory',
		['/api/push', '/api/push/sender', '/api/push/subscription'],
		['GET', 'POST', 'DELETE']
	),
	bind('SpeechServerFactory', ['/api/speech'], ['GET', 'POST']),
	bind('TasksServerFactory', ['/api/tracker-overview'], ['GET', 'PUT']),
	bind('TasksServerFactory', ['/api/tracker-overview/deliveries'], ['GET', 'HEAD']),
	bind('MessagesServerFactory', ['/api/outgoing-drafts'], ['GET', 'POST']),
	bind('VaultServerFactory', ['/api/cloud-grants/[action]'], ['POST']),
	bind('DownloadsServerFactory', ['/downloads/[asset]'], ['GET', 'HEAD']),
	bind('SyncServerFactory', ['/api/sync/v1/[...path]'], ['GET', 'POST', 'PUT']),
	bind('SecureBrowserServerFactory', ['/api/protected-browser'], ['POST']),
	bind('FeedbackServerFactory', ['/api/feedback'], ['POST']),
	bind('ExplorerFactory', catalogRoutes, ['GET']),
	bind('CommentsServerFactory', ['/api/projects/[project]/comments'], ['GET', 'POST']),
	bind(
		'CommentsServerFactory',
		[
			'/api/projects/[project]/comments/[comment]/reply',
			'/api/projects/[project]/comments/[comment]/resolve'
		],
		['POST']
	),
	bind(
		'PlatformsServerFactory',
		['/api/projects/[project]/platforms', '/api/projects/[project]/platforms/[platform]'],
		['GET']
	),
	bind('PlatformsServerFactory', ['/api/projects/[project]/platforms/[platform]/release'], ['POST'])
];
const WORKER_HANDLERS: Record<HubWorkerApiFactoryName, HubApiFactoryHandler> = {
	ComputersServerFactory: handleComputers,
	GatewayServerFactory: serveHubApiGateway,
	PrototypesServerFactory: servePrototypes,
	SchedulesServerFactory: handleSchedules,
	QuotaServerFactory: handleQuota,
	PlansServerFactory: mapRoute('PlansServerFactory', 'read'),
	SearchServerFactory: handleSearch,
	HomeServerFactory: handleHome,
	ChatServerFactory: serveChat,
	TimelinesServerFactory: serveTimelines,
	AgentsServerFactory: (event) =>
		new URL(event.request.url).pathname.startsWith('/api/runs/')
			? handleRunControl(event)
			: handleHome(event),
	TasksServerFactory: serveTrackerOverviewRoute,
	NotificationsServerFactory: (event) =>
		handlePush({ request: event.request, platform: event.platform }),
	SpeechServerFactory: (event) =>
		handleSpeech({ request: event.request, platform: event.platform }),
	MessagesServerFactory: serveOutgoingDraftsRoute,
	VaultServerFactory: serveCloudGrant,
	DownloadsServerFactory: serveDownloadAsset,
	SyncServerFactory: serveAccountSyncRoute,
	SecureBrowserServerFactory: serveProtectedBrowserRoute,
	FeedbackServerFactory: serveFeedback,
	AppsServerFactory: handleAppsOperation,
	CommentsServerFactory: handleCommentsOperation,
	PlatformsServerFactory: handlePlatformsOperation
};
const priorNames: Record<LegacyServerFactoryName, HubWorkerApiFactoryName> = {
	HubApiGatewayFactory: 'GatewayServerFactory',
	AccountSyncFactory: 'SyncServerFactory',
	DownloadsFactory: 'DownloadsServerFactory',
	CloudGrantsFactory: 'VaultServerFactory',
	OutgoingDraftsFactory: 'MessagesServerFactory',
	ProtectedBrowserFactory: 'SecureBrowserServerFactory',
	SpeechTranscriptionFactory: 'SpeechServerFactory',
	PushNotificationsFactory: 'NotificationsServerFactory'
};
const currentName = (name: HubWorkerApiFactoryName | LegacyServerFactoryName) =>
	Object.hasOwn(priorNames, name)
		? priorNames[name as LegacyServerFactoryName]
		: (name as HubWorkerApiFactoryName);
const TASK_OPS: Partial<Record<HubApiFactoryOperation, HubApiFactoryHandler>> = {
	personal: serveHubPersonal,
	deliveries: serveTrackerDeliveriesRoute,
	default: (e) => WORKER_HANDLERS.TasksServerFactory(e)
};
const DL_OPS: Partial<Record<HubApiFactoryOperation, HubApiFactoryHandler>> = {
	'download-get': (e) => serveDownloadAsset(e, 'GET'),
	'download-head': (e) => serveDownloadAsset(e, 'HEAD'),
	default: (e) => WORKER_HANDLERS.DownloadsServerFactory(e)
};
const runOp = (
	map: Partial<Record<HubApiFactoryOperation, HubApiFactoryHandler>>,
	e: HubApiFactoryEvent,
	op: HubApiFactoryOperation
) => map[op]?.(e) ?? Promise.resolve(new Response(null, { status: 404 }));
const OP_HANDLERS = {
	PlansServerFactory: (e: HubApiFactoryEvent, op: HubApiFactoryOperation) =>
		runOp(
			{
				read: mapRoute('PlansServerFactory', 'read'),
				approve: mapRoute('PlansServerFactory', 'approve'),
				answer: mapRoute('PlansServerFactory', 'answer')
			},
			e,
			op
		),
	ComputersServerFactory: (e: HubApiFactoryEvent, op: HubApiFactoryOperation) =>
		runOp({ default: handleComputers, 'computer-mode': handleComputerMode }, e, op),
	TasksServerFactory: (e: HubApiFactoryEvent, op: HubApiFactoryOperation) => runOp(TASK_OPS, e, op),
	DownloadsServerFactory: (e: HubApiFactoryEvent, op: HubApiFactoryOperation) =>
		runOp(DL_OPS, e, op),
	AppsServerFactory: handleAppsOperation,
	CommentsServerFactory: handleCommentsOperation,
	PlatformsServerFactory: handlePlatformsOperation
} as const;
/** Dispatches a SvelteKit API event through its registered Harness factory. */
export async function dispatchHubApiFactory(
	factory: HubWorkerApiFactoryName | LegacyServerFactoryName,
	event: HubApiFactoryEvent,
	operation: HubApiFactoryOperation = 'default'
): Promise<Response> {
	const name = currentName(factory);
	const direct = (
		OP_HANDLERS as Partial<Record<HubWorkerApiFactoryName, typeof handleAppsOperation>>
	)[name];
	if (direct) return direct(event, operation);
	const isDirectOnly = name === 'GatewayServerFactory' || name === 'SyncServerFactory';
	if (isDirectOnly && operation !== 'default') return new Response(null, { status: 404 });
	return WORKER_HANDLERS[name](event);
}
/** Creates a thin bare-bones SvelteKit RequestHandler bound to a registered Harness factory. */
export function createFactoryRouteHandler(
	factory: HubWorkerApiFactoryName | LegacyServerFactoryName,
	operation: HubApiFactoryOperation = 'default'
): HubApiFactoryHandler {
	return (event) => dispatchHubApiFactory(factory, event, operation);
}
