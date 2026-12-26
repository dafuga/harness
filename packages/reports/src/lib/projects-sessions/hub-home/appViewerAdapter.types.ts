import type {
	AppsLastUsedStore,
	AppsViewerProjection
} from '../../../../../hub/src/lib/factories/AppsFactory.types';
import type {
	AppCommentSubmission,
	AppEnvironmentComments
} from '../../../components/projects-sessions/hub-home/AppPage.types';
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
	/** The app viewer alone restores its last environment on this device. */
	readonly lastUsedStore?: AppsLastUsedStore;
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

export type AppCommentsFailureReason =
	| 'missing-scope'
	| 'not-found'
	| 'unauthorized'
	| 'revision-conflict'
	| 'host-blocked'
	| 'unavailable'
	| 'invalid-response';

export interface AppCommentsLoadOptions {
	/** Display name for the signed-in owner; defaults to "You". Raw account ids are never shown. */
	readonly viewerName?: string;
	readonly projectId: string;
	readonly environment: AppEnvironmentItem;
	readonly revision?: string | null;
	readonly allowedHosts?: readonly string[];
	readonly partId?: string;
	readonly pageId?: string;
	readonly fetcher?: AppViewerFetcher;
}

export type AppCommentsLoadResult =
	| {
			readonly ok: true;
			readonly comments: AppEnvironmentComments;
			readonly ownerGated: false;
			readonly revision: string;
			readonly versionId: string;
	  }
	| {
			readonly ok: false;
			readonly reason: AppCommentsFailureReason;
			readonly status?: number;
			readonly message: string;
			readonly ownerGated: boolean;
			readonly comments: AppEnvironmentComments;
	  };

export type AppCommentsReader = (options: AppCommentsLoadOptions) => Promise<AppCommentsLoadResult>;

export interface AppCommentWriteOptions {
	readonly submission: AppCommentSubmission;
	readonly environment: AppEnvironmentItem;
	readonly revision?: string | null;
	readonly allowedHosts?: readonly string[];
	readonly fetcher?: AppViewerFetcher;
}

export interface AppCommentWriteReceipt {
	readonly state: 'shared';
	readonly kind: 'comment' | 'reply';
	readonly commentId: string;
	readonly threadId: string;
	readonly projectId: string;
	readonly environmentId: string;
	readonly versionId: string;
	readonly revision: string;
	readonly partId: string;
	readonly pageId: string;
	readonly idempotencyKey: string;
	readonly taskIntentId?: string;
	readonly replayed: boolean;
}

export type AppCommentWriter = (options: AppCommentWriteOptions) => Promise<AppCommentWriteReceipt>;

export interface ResolvedCommentScope {
	readonly ok: true;
	readonly projectId: string;
	readonly revision: string;
	readonly versionId: string;
	readonly host: string | null;
	readonly hosts?: readonly string[];
}

export type CommentScopeResult =
	| ResolvedCommentScope
	| { readonly ok: false; readonly reason: 'missing-scope' | 'host-blocked' };

export interface VerifiedCommentTarget {
	readonly scope: ResolvedCommentScope;
	readonly env: AppEnvironmentItem;
	readonly key: string;
	readonly text: string;
	readonly pageId: string;
	readonly partId: string;
	readonly threadId?: string;
}
