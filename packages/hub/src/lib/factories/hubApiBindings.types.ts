// @harness-uid u_bl5xvb5dzw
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

export type HubNodeApiFactoryName = 'ExplorerFactory';

export type HubApiFactoryName = HubWorkerApiFactoryName | HubNodeApiFactoryName;

export interface HubApiFactoryRouteBinding {
	factory: HubApiFactoryName;
	routes: readonly string[];
	methods: readonly string[];
}
