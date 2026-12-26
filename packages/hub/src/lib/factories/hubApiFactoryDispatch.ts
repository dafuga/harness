export { HUB_API_FACTORY_BINDINGS } from './HubApiGatewayFactory.bindings';
import { createFactoryRouteHandler as mapRoute } from './PlansServerFactory.maps';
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
import { serveDownloadAsset } from './DownloadsServerFactory';
import { serveFeedback } from './FeedbackServerFactory';
import { handleAppsOperation } from './AppsServerFactory.serve';
import { handleCommentsOperation } from '../../routes/api/projects/[project]/comments/serveComments';
import { handlePlatformsOperation } from './PlatformsServerFactory.serve';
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
