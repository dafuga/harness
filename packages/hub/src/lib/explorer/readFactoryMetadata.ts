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
	TimelinesServerFactory: [
		'/api/timelines/[design]',
		'/api/timelines/[design]/play',
		'/api/timelines/[design]/compare'
	],
	PrototypesServerFactory: ['/api/prototypes/[plan]'],
	SchedulesServerFactory: ['/api/schedules'],
	QuotaServerFactory: ['/api/quota'],
	ExplorerFactory: [
		'HubProjectFactoriesPage',
		'HubExplorePage',
		'/api/explore',
		'/api/explore/screenshot/[file]'
	],
	TasksFactory: ['HubTasksDuetPage'],
	TaskDetailFactory: ['HubTasksDuetPage', 'TaskDetailPane'],
	ProjectsFactory: ['HubProjectsPage'],
	ProjectDetailFactory: ['HubProjectDetailPage', 'HubProjectFactoriesPage'],
	FeedbackFactory: ['FeedbackWidget'],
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
	TasksServerFactory: [
		'/api/hub-personal',
		'/api/tracker-overview',
		'/api/tracker-overview/deliveries'
	],
	PushNotificationsFactory: ['/api/push', '/api/push/sender', '/api/push/subscription'],
	SpeechServerFactory: ['/api/speech'],
	MessagesServerFactory: ['/api/outgoing-drafts'],
	VaultServerFactory: ['/api/cloud-grants/[action]'],
	DownloadsServerFactory: ['/downloads/[asset]'],
	SyncServerFactory: ['/api/sync/v1/[...path]'],
	SecureBrowserServerFactory: ['/api/protected-browser']
};

const WIRED_API_FACTORY_NAMES = new Set([
	'GatewayServerFactory',
	'TimelinesServerFactory',
	'PrototypesServerFactory',
	'SchedulesServerFactory',
	'QuotaServerFactory',
	'HomeFactory',
	'ChatServerFactory',
	'AgentsFactory',
	'TasksServerFactory',
	'PushNotificationsFactory',
	'SpeechServerFactory',
	'MessagesServerFactory',
	'VaultServerFactory',
	'DownloadsServerFactory',
	'SyncServerFactory',
	'SecureBrowserServerFactory',
	'FeedbackServerFactory',
	'ExplorerFactory'
]);

const WIRED_CLI_FACTORY_NAMES = new Set([
	'FactoryBuildFactory',
	'FactoryPlanFactory',
	'PrototypeFactory'
]);

/** @pure Resolves declared UI, CLI and API route consumers for a registered factory. */
export function resolveFactoryConsumers(name: string, group: ExplorerFactoryGroup): string[] {
	const server = API_CONSUMER_NAMES.get(name);
	if (server) return [server];
	const consumers = FACTORY_CONSUMERS[name];
	return (
		consumers ?? (isWiredCommandFactory(name) || group === 'build-pipeline' ? ['Harness CLI'] : [])
	);
}

/** @pure Returns true when a factory is actively wired to a live Hub API route. */
export function isWiredApiFactory(name: string): boolean {
	return WIRED_API_FACTORY_NAMES.has(API_CONSUMER_NAMES.get(name) ?? name);
}

/** @pure Returns true when a factory is actively wired to a live Harness CLI command runner. */
export function isWiredCommandFactory(name: string): boolean {
	return WIRED_CLI_FACTORY_NAMES.has(name);
}

/** @pure Returns true when a factory is actively wired to a live Hub UI, API route or CLI runner. */
export function isWiredFactory(name: string): boolean {
	// hubHomeReads uses the app-side ChatFactory for send, poll and receive.
	return name === 'ChatFactory' || isWiredApiFactory(name) || isWiredCommandFactory(name);
}

/** @pure Extracts declared inputs, outputs, states, and error codes from a factory.json spec. */
export function extractFactoryContract(spec: FactorySpecJson): ExplorerPartContract {
	const inputs = (spec.interface?.inputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const outputs = (spec.interface?.outputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const states = (spec.states?.nodes ?? []).map((node) => node.id ?? '').filter(Boolean);
	const errors = (spec.interface?.errors ?? []).map((err) => err.code ?? '').filter(Boolean);
	return { inputs, outputs, states, errors };
}
