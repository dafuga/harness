// @harness-uid u_bl5xvb5dzw
import type { HubApiFactoryRouteBinding } from './HubApiGatewayFactory.bindings.types';

export const catalogRoutes = [
	'/api/explore',
	'/api/explore/screenshot/[file]',
	'/api/explore/history/[part]',
	'/api/explore/commit/[sha]',
	'/api/explore/built/[project]',
	'/api/projects/[project]/catalog',
	'/api/projects/[project]/catalog/[file]'
];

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
