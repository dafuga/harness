/** Error codes declared by the approved AppsFactory contract. */
export type AppsFactoryErrorCode =
	| 'ENVIRONMENT_ASLEEP'
	| 'APP_NOT_SHOWN_IN_HUB'
	| 'NOT_LIVE'
	| 'UNAUTHORIZED_ACCESS'
	| 'REVISION_CONFLICT';

export type AppsViewerState = 'ready' | 'asleep' | 'not-live' | 'secure-browser';

export type AppsOpenability = 'yes' | 'asleep' | 'not-live';

export type AppsRecoveryAction = 'none' | 'offer-start' | 'open-secure-browser' | 'unavailable';

export type AppsEnvironmentHealth =
	| 'healthy'
	| 'degraded'
	| 'unhealthy'
	| 'asleep'
	| 'not-live'
	| 'unknown';

export interface AppsViewerProject {
	readonly id: string;
	readonly name: string;
	readonly authorized: boolean;
	readonly shownInHub?: boolean;
	readonly secureBrowser?: boolean;
	readonly allowedHosts?: readonly string[];
	readonly allowedEnvironments?: readonly string[];
	readonly expectedRevision?: string | number;
}

export interface AppsViewerEnvironmentInput {
	readonly id: string;
	readonly name?: string;
	readonly version: string;
	readonly revision: string | number;
	readonly address?: string | null;
	readonly health?: AppsEnvironmentHealth;
	readonly live?: boolean;
	readonly asleep?: boolean;
	readonly secureBrowser?: boolean;
	readonly accessGranted?: boolean;
}

export interface AppsViewerInput {
	readonly project: AppsViewerProject | null | undefined;
	readonly environments: readonly AppsViewerEnvironmentInput[];
	readonly chosenEnvironment: string | null | undefined;
	readonly expectedRevision?: string | number;
}

export interface AppsViewerEnvironment {
	readonly id: string;
	readonly name: string;
	readonly version: string;
	readonly revision: string;
	readonly address: string | null;
	readonly health: AppsEnvironmentHealth;
	readonly state: AppsViewerState;
	readonly canBeOpened: AppsOpenability;
	readonly selected: boolean;
}

export interface AppsLastUsedPreference {
	readonly projectId: string;
	readonly environmentId: string;
	readonly revision: string;
	readonly save: boolean;
	readonly revisionConflict: boolean;
}

export interface AppsViewerProjection {
	readonly projectId: string;
	readonly state: AppsViewerState;
	readonly addressToShow: string | null;
	readonly environmentList: readonly AppsViewerEnvironment[];
	readonly chosenEnvironment: AppsViewerEnvironment;
	readonly version: string;
	readonly revision: string;
	readonly canBeOpened: AppsOpenability;
	readonly openInSecureBrowser: boolean;
	readonly commentsPreserved: boolean;
	readonly recoveryAction: AppsRecoveryAction;
	readonly lastUsedPreference: AppsLastUsedPreference;
}

export interface AppsLastUsedEntry {
	readonly environmentId: string;
	readonly revision: string;
}

export type AppsLastUsedStore = Readonly<Record<string, AppsLastUsedEntry>>;

export interface AppsLastUsedUpdateInput {
	readonly projectId: string;
	readonly environmentId: string;
	readonly currentRevision: string | number;
	readonly expectedRevision: string | number;
	readonly authorized: boolean;
}

export interface AppsLastUsedUpdateResult {
	readonly saved: boolean;
	readonly replayed: boolean;
	readonly errorCode: AppsFactoryErrorCode | null;
	readonly store: AppsLastUsedStore;
}
