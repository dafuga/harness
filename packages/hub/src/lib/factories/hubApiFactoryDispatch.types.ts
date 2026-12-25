export type {
	HubWorkerApiFactoryName,
	HubNodeApiFactoryName,
	HubApiFactoryName,
	HubApiFactoryRouteBinding
} from './HubApiGatewayFactory.bindings.types';

export type LegacyServerFactoryName =
	| 'HubApiGatewayFactory'
	| 'AccountSyncFactory'
	| 'DownloadsFactory'
	| 'CloudGrantsFactory'
	| 'OutgoingDraftsFactory'
	| 'ProtectedBrowserFactory'
	| 'SpeechTranscriptionFactory'
	| 'PushNotificationsFactory';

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
