import { trackerFactoryConsumers } from './trackerFactoryConsumers';
import type {
	ExplorerFactoryGroup,
	ExplorerPartContract,
	FactorySpecJson
} from './readLiveProjectParts.types';
// Only the server factory owns the URL. Related factory specs link to that server.
const API_CONSUMER_NAMES = new Map([
	['AccountSyncFactory', 'SyncServerFactory'],
	['CloudGrantsFactory', 'VaultServerFactory'],
	['DownloadsFactory', 'DownloadsServerFactory'],
	['HubApiGatewayFactory', 'GatewayServerFactory'],
	['OutgoingDraftsFactory', 'MessagesServerFactory'],
	['PersonalApiFactory', 'TasksServerFactory'],
	['ProtectedBrowserFactory', 'SecureBrowserServerFactory'],
	['PrototypesFactory', 'PrototypesServerFactory'],
	['QuotaFactory', 'QuotaServerFactory'],
	['SpeechTranscriptionFactory', 'SpeechServerFactory'],
	['TimelinesFactory', 'TimelinesServerFactory'],
	['TrackerOverviewFactory', 'TasksServerFactory']
]);
const FACTORY_CONSUMERS: Record<string, string[]> = {
	...trackerFactoryConsumers,
	CompareFactory: ['PrototypePage', 'AppPage'],
	TimelinesServerFactory: [
		'/api/timelines/[design]',
		'/api/timelines/[design]/play',
		'/api/timelines/[design]/compare'
	],
	PrototypesServerFactory: ['/api/prototypes/[plan]', '/api/prototypes/imports'],
	SchedulesServerFactory: ['/api/schedules'],
	QuotaServerFactory: ['/api/quota'],
	SearchServerFactory: ['/api/search'],
	ExplorerFactory: [
		'HubProjectFactoriesPage',
		'HubExplorePage',
		'/api/explore',
		'/api/explore/screenshot/[file]',
		'/api/projects/[project]/catalog',
		'/api/projects/[project]/catalog/[file]'
	],
	TasksFactory: ['HubTasksDuetPage'],
	TaskDetailFactory: ['HubTasksDuetPage', 'TaskDetailPane'],
	ProjectsFactory: ['HubProjectsPage'],
	ProjectDetailFactory: ['HubProjectDetailPage', 'HubProjectFactoriesPage'],
	FeedbackFactory: [],
	AgentsServerFactory: ['HubAgentController'],
	DecisionsServerFactory: ['reviewedAsksJob'],
	AppsFactory: ['serveAppsGuard'],
	ComputersFactory: ['HubHome', 'HubComputersPage'],
	SchedulesFactory: ['SchedulesPage', 'ScheduleCalendar'],
	SearchFactory: ['SearchWindow'],
	CommentsFactory: ['CommentsFactory.waiting'],
	FeedbackServerFactory: ['/api/feedback'],
	HomeFactory: ['HubHomePage', '/api/hub-home', '/api/hub-home/design', '/api/hub-home/doc'],
	ChatServerFactory: ['/api/hub-home/chat'],
	ChatFactory: ['HubAgentsPage', 'HubHomePage'],
	AgentsFactory: ['HubAgentsPage', '/api/hub-home/agents'],
	PlansFactory: ['HubPlansPage'],
	RemindersFactory: ['HubRemindersPage'],
	ScheduledFactory: ['HubScheduledPage'],
	SettingsFactory: ['HubSettingsPage'],
	VaultRequestsFactory: ['HubVaultPage'],
	AuthDevicesFactory: ['HubDevicesPage', 'HubSignInGate'],
	GatewayServerFactory: ['/api/[...path]'],
	ComputersServerFactory: ['/api/computers', '/api/computers/[id]/mode'],
	TasksServerFactory: [
		'/api/hub-personal',
		'/api/tracker-overview',
		'/api/tracker-overview/deliveries'
	],
	NotificationsFactory: ['NotificationList'],
	PushNotificationsFactory: ['/api/push', '/api/push/sender', '/api/push/subscription'],
	NotificationsServerFactory: ['/api/push', '/api/push/sender', '/api/push/subscription'],
	SpeechServerFactory: ['/api/speech'],
	MessagesServerFactory: ['/api/outgoing-drafts'],
	VaultServerFactory: ['/api/cloud-grants/[action]'],
	VaultFactory: ['VaultServerFactory', 'VaultPage', 'VaultRequest'],
	SignInFactory: ['LoginPanel', 'NativeApproval'],
	SignInServerFactory: [
		'HubAuthController',
		'/api/auth/status',
		'/api/auth/challenge',
		'/api/auth/google',
		'/api/auth/logout',
		'/api/auth/email/start',
		'/api/auth/email/verify',
		'/api/auth/native/start',
		'/api/auth/native/approve',
		'/api/auth/native/return',
		'/api/auth/native/devices',
		'/api/account/devices',
		'/api/auth/native/poll',
		'/api/auth/native/exchange',
		'/api/github/status',
		'/api/github/connect',
		'/api/github/callback',
		'/api/github/repositories',
		'/api/github/disconnect'
	],
	DownloadsServerFactory: ['/downloads/[asset]'],
	SyncServerFactory: ['/api/sync/v1/[...path]'],
	SecureBrowserServerFactory: ['/api/protected-browser'],
	PlatformsServerFactory: [
		'/api/projects/[project]/platforms',
		'/api/projects/[project]/platforms/[platform]'
	],
	PlatformsFactory: ['PlatformsPage', 'ProjectsPage'],
	AppsServerFactory: [
		'/api/projects/[project]/apps',
		'/api/projects/[project]/apps/builds',
		'/api/projects/[project]/apps/builds/[version]/open',
		'/api/projects/[project]/apps/[env]/open',
		'/api/projects/[project]/apps/[env]/start',
		'/api/projects/[project]/apps/[env]/release'
	],
	CommentsServerFactory: [
		'/api/projects/[project]/comments',
		'/api/projects/[project]/comments/[comment]/reply',
		'/api/projects/[project]/comments/[comment]/resolve'
	],
	ProjectsServerFactory: [
		'/api/projects',
		'/api/projects/[projectId]',
		'/api/projects/[projectId]/members',
		'/api/projects/[projectId]/invitations'
	],
	PlansServerFactory: [
		'/api/hub-home/doc',
		'/api/hub-home/design',
		'/api/maps/[task]',
		'/api/maps/[task]/approve',
		'/api/maps/[task]/tickets/[id]/answer'
	],
	PartsServerFactory: [
		'/api/projects/[projectId]/snapshot',
		'/api/projects/[projectId]/registry',
		'/api/projects/[projectId]/entity',
		'/api/projects/[projectId]/history',
		'/api/projects/[projectId]/source',
		'/api/projects/[projectId]/messages',
		'/api/projects/[projectId]/threads',
		'/api/projects/[projectId]/image'
	]
};
const WIRED_API_FACTORY_NAMES = new Set([
	...Object.keys(trackerFactoryConsumers),
	'AgentsServerFactory',
	'GatewayServerFactory',
	'ComputersServerFactory',
	'TimelinesServerFactory',
	'PrototypesServerFactory',
	'SchedulesServerFactory',
	'QuotaServerFactory',
	'SearchServerFactory',
	'HomeFactory',
	'ChatServerFactory',
	'AgentsFactory',
	'TasksServerFactory',
	'PushNotificationsFactory',
	'NotificationsServerFactory',
	'SpeechServerFactory',
	'MessagesServerFactory',
	'VaultServerFactory',
	'SignInServerFactory',
	'DownloadsServerFactory',
	'SyncServerFactory',
	'SecureBrowserServerFactory',
	'FeedbackServerFactory',
	'ExplorerFactory',
	'AppsServerFactory',
	'CommentsServerFactory',
	'ProjectsServerFactory',
	'PlatformsServerFactory',
	'PlansServerFactory',
	'PartsServerFactory'
]);
/** @pure Resolves declared UI, CLI and API route consumers for a registered factory. */
export function resolveFactoryConsumers(name: string, group: ExplorerFactoryGroup): string[] {
	const server = API_CONSUMER_NAMES.get(name);
	if (server) return [server];
	const cli = isWiredCommandFactory(name) || group === 'build-pipeline';
	return FACTORY_CONSUMERS[name] ?? (cli ? ['Harness CLI'] : []);
}
/** @pure Returns true when a factory is actively wired to a live Hub API route. */
export function isWiredApiFactory(name: string): boolean {
	return WIRED_API_FACTORY_NAMES.has(API_CONSUMER_NAMES.get(name) ?? name);
}
/** @pure Returns true when a factory is actively wired to a live Harness CLI command runner. */
export function isWiredCommandFactory(name: string): boolean {
	return ['FactoryBuildFactory', 'FactoryPlanFactory', 'PrototypeFactory'].includes(name);
}
/** @pure Returns true when a factory is actively wired to a live Hub UI, API route or CLI runner. */
export function isWiredFactory(name: string): boolean {
	return (
		[
			'ChatFactory',
			'DecisionsServerFactory',
			'NotificationsFactory',
			'SignInFactory',
			'VaultFactory',
			'CompareFactory',
			'AppsFactory',
			'PlatformsFactory',
			'ComputersFactory',
			'SchedulesFactory',
			'SearchFactory'
		].includes(name) ||
		isWiredApiFactory(name) ||
		isWiredCommandFactory(name)
	);
}
/** @pure Extracts declared inputs, outputs, states, and error codes from a factory.json spec. */
export function extractFactoryContract(spec: FactorySpecJson): ExplorerPartContract {
	const inputs = (spec.interface?.inputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const outputs = (spec.interface?.outputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const states = (spec.states?.nodes ?? []).map((node) => node.id ?? '').filter(Boolean);
	const errors = (spec.interface?.errors ?? []).map((err) => err.code ?? '').filter(Boolean);
	return { inputs, outputs, states, errors };
}
