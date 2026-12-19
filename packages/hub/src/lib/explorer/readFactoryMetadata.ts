import type {
	ExplorerFactoryGroup,
	ExplorerPartContract,
	FactorySpecJson
} from './readLiveProjectParts.types';

const FACTORY_CONSUMERS: Record<string, string[]> = {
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
	FeedbackFactory: ['FeedbackWidget', '/api/feedback'],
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
	HubApiGatewayFactory: ['/api/[...path]'],
	PersonalApiFactory: ['/api/hub-personal'],
	PushNotificationsFactory: ['/api/push', '/api/push/sender', '/api/push/subscription'],
	SpeechTranscriptionFactory: ['/api/speech'],
	TrackerOverviewFactory: ['/api/tracker-overview', '/api/tracker-overview/deliveries'],
	OutgoingDraftsFactory: ['/api/outgoing-drafts'],
	CloudGrantsFactory: ['/api/cloud-grants/[action]'],
	DownloadsFactory: ['/downloads/[asset]'],
	AccountSyncFactory: ['/api/sync/v1/[...path]'],
	ProtectedBrowserFactory: ['/api/protected-browser']
};

const WIRED_API_FACTORY_NAMES = new Set([
	'HubApiGatewayFactory',
	'HomeFactory',
	'ChatServerFactory',
	'AgentsFactory',
	'PersonalApiFactory',
	'PushNotificationsFactory',
	'SpeechTranscriptionFactory',
	'TrackerOverviewFactory',
	'OutgoingDraftsFactory',
	'CloudGrantsFactory',
	'DownloadsFactory',
	'AccountSyncFactory',
	'ProtectedBrowserFactory',
	'FeedbackFactory',
	'ExplorerFactory'
]);

const WIRED_CLI_FACTORY_NAMES = new Set(['FactoryBuildFactory', 'FactoryPlanFactory']);

/** @pure Resolves declared UI and API route consumers for a registered factory. */
export function resolveFactoryConsumers(name: string, group: ExplorerFactoryGroup): string[] {
	return FACTORY_CONSUMERS[name] ?? (group === 'build-pipeline' ? ['Harness CLI'] : []);
}

/** @pure Returns true when a factory is actively wired to a live Hub API route. */
export function isWiredApiFactory(name: string): boolean {
	return WIRED_API_FACTORY_NAMES.has(name);
}

/** @pure Returns true when a factory is actively wired to a live Harness CLI command runner. */
export function isWiredCommandFactory(name: string): boolean {
	return WIRED_CLI_FACTORY_NAMES.has(name);
}

/** @pure Returns true when a factory is actively wired to a live Hub API route or CLI runner. */
export function isWiredFactory(name: string): boolean {
	return WIRED_API_FACTORY_NAMES.has(name) || WIRED_CLI_FACTORY_NAMES.has(name);
}

/** @pure Extracts declared inputs, outputs, states, and error codes from a factory.json spec. */
export function extractFactoryContract(spec: FactorySpecJson): ExplorerPartContract {
	const inputs = (spec.interface?.inputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const outputs = (spec.interface?.outputs ?? []).map((item) => item.name ?? '').filter(Boolean);
	const states = (spec.states?.nodes ?? []).map((node) => node.id ?? '').filter(Boolean);
	const errors = (spec.interface?.errors ?? []).map((err) => err.code ?? '').filter(Boolean);
	return { inputs, outputs, states, errors };
}
