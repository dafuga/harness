/**
 * Registered Hub backend API factory names matching designs/factories/<Name>/factory.json.
 * Every SvelteKit +server.ts route in packages/hub delegates to one of these factories.
 */
export type HubWorkerApiFactoryName =
	| 'HubApiGatewayFactory'
	| 'HomeFactory'
	| 'AgentsFactory'
	| 'TasksServerFactory'
	| 'PersonalApiFactory'
	| 'PushNotificationsFactory'
	| 'SpeechTranscriptionFactory'
	| 'TrackerOverviewFactory'
	| 'OutgoingDraftsFactory'
	| 'CloudGrantsFactory'
	| 'DownloadsFactory'
	| 'AccountSyncFactory'
	| 'ProtectedBrowserFactory'
	| 'FeedbackFactory';

export type HubNodeApiFactoryName = 'ExplorerFactory';

export type HubApiFactoryName = HubWorkerApiFactoryName | HubNodeApiFactoryName;

export type HubApiFactoryOperation =
	| 'default'
	| 'deliveries'
	| 'personal'
	| 'download-get'
	| 'download-head'
	| 'explore-parts'
	| 'explore-screenshot';

/** Minimal SvelteKit RequestEvent shape accepted by Hub backend factory handlers and tests. */
export interface HubApiFactoryEvent {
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
