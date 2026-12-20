import type {
	AppsLastUsedStore,
	AppsViewerProjection
} from '../../../../../hub/src/lib/factories/AppsFactory.types';
import type { AppEnvironmentItem } from '../../../components/projects-sessions/hub-home/BrowserBar.types';

export type AppViewerFailureReason =
	| 'missing-project'
	| 'not-found'
	| 'unauthorized'
	| 'unavailable'
	| 'invalid-response'
	| 'host-blocked';

export type AppViewerFetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface AppViewerLoadOptions {
	readonly projectId: string;
	readonly projectName?: string;
	readonly allowedHosts?: readonly string[];
	readonly preferredEnvironment?: string | null;
	readonly shownInHub?: boolean;
	readonly fetcher?: AppViewerFetcher;
}

export type AppViewerLoadResult =
	| {
			readonly ok: true;
			readonly projectId: string;
			readonly projectName: string;
			readonly revision: string;
			readonly environments: readonly AppEnvironmentItem[];
			readonly selectedEnvironmentId: string | null;
			readonly openInSecureBrowser: boolean;
			readonly projection: AppsViewerProjection | null;
			readonly lastUsedStore?: AppsLastUsedStore;
	  }
	| {
			readonly ok: false;
			readonly reason: AppViewerFailureReason;
			readonly status?: number;
			readonly message: string;
	  };

export type AppViewerReader = (options: AppViewerLoadOptions) => Promise<AppViewerLoadResult>;

export type AppViewerHealth =
	| 'healthy'
	| 'degraded'
	| 'unhealthy'
	| 'asleep'
	| 'not-live'
	| 'unknown';

export interface AppsListEnvironmentSummary {
	readonly order: number;
	readonly environment: string;
	readonly address: string | null;
	readonly version: string;
	readonly health: AppViewerHealth;
	readonly live: boolean;
	readonly asleep: boolean;
	readonly secureBrowser: boolean;
}

export interface AppsListPayload {
	readonly projectId: string;
	readonly revision: string;
	readonly environmentsInOrder: readonly AppsListEnvironmentSummary[];
}

export interface AppViewerProjectConfig {
	readonly projectId: string;
	readonly projectName?: string;
	readonly allowedHosts?: readonly string[];
	readonly shownInHub?: boolean;
}
