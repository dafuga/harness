/**
 * Registered Hub backend API factory names matching designs/factories/<Name>/factory.json.
 * Every SvelteKit +server.ts route in packages/hub delegates to one of these factories.
 */
export type HubWorkerApiFactoryName =
	| 'TimelinesServerFactory'
	| 'PrototypesServerFactory'
	| 'SchedulesServerFactory'
	| 'QuotaServerFactory'
	| 'PlansServerFactory'
	| 'SearchServerFactory'
	| 'GatewayServerFactory'
	| 'HomeServerFactory'
	| 'ChatServerFactory'
	| 'AgentsServerFactory'
	| 'TasksServerFactory'
	| 'NotificationsServerFactory'
	| 'SpeechServerFactory'
	| 'MessagesServerFactory'
	| 'VaultServerFactory'
	| 'DownloadsServerFactory'
	| 'SyncServerFactory'
	| 'SecureBrowserServerFactory'
	| 'FeedbackServerFactory'
	| 'ComputersServerFactory'
	| 'AppsServerFactory'
	| 'CommentsServerFactory'
	| 'PlatformsServerFactory';

export type LegacyServerFactoryName =
	| 'HubApiGatewayFactory'
	| 'AccountSyncFactory'
	| 'DownloadsFactory'
	| 'CloudGrantsFactory'
	| 'OutgoingDraftsFactory'
	| 'ProtectedBrowserFactory'
	| 'SpeechTranscriptionFactory'
	| 'PushNotificationsFactory';

export type HubNodeApiFactoryName = 'ExplorerFactory';

export type HubApiFactoryName = HubWorkerApiFactoryName | HubNodeApiFactoryName;

export type HubApiFactoryOperation =
	| 'default'
	| 'deliveries'
	| 'personal'
	| 'download-get'
	| 'download-head'
	| 'explore-parts'
	| 'explore-screenshot'
	| 'read'
	| 'approve'
	| 'answer'
	| 'computer-mode'
	| 'apps-list'
	| 'apps-open'
	| 'apps-start'
	| 'apps-release'
	| 'apps-builds'
	| 'apps-build-open'
	| 'comments-list'
	| 'comments-create'
	| 'comments-reply'
	| 'comments-resolve'
	| 'platforms-list'
	| 'platforms-detail'
	| 'platforms-release';

/** Minimal SvelteKit RequestEvent shape accepted by Hub backend factory handlers and tests. */
export interface HubApiFactoryEvent {
	fetch?: typeof fetch;
	request: Request;
	platform?: App.Platform;
	url?: URL;
	params?: Record<string, string | undefined>;
}

export type HubApiFactoryHandler = (event: HubApiFactoryEvent) => Promise<Response>;

export interface HubApiFactoryRouteBinding {
	factory: HubApiFactoryName;
	routes: readonly string[];
	methods: readonly string[];
}
