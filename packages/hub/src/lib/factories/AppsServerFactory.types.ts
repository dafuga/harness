import type { AppsBuildSource } from './AppsServerFactory.builds.types';

export type {
	AppsBuildOpenIntent,
	AppsBuildOpenIntentInput,
	AppsBuildSource,
	AppsBuildsList,
	AppsBuildSummary
} from './AppsServerFactory.builds.types';

/** Error codes declared by the approved AppsServerFactory contract. */
export type AppsServerErrorCode =
	| 'PRODUCTION_APPROVAL_REQUIRED'
	| 'NEW_VERSION_DOES_NOT_START'
	| 'PROJECT_NOT_FOUND'
	| 'REVISION_CONFLICT'
	| 'BUILD_NOT_FOUND'
	| 'BUILD_UNAVAILABLE'
	| 'ENVIRONMENT_ASLEEP'
	| 'APP_NOT_SHOWN_IN_HUB'
	| 'NOT_LIVE';

export type AppsReleaseOutcomeKind = 'released' | 'refused' | 'rolled-back' | 'not-found';

export type AppsHealthStatus =
	| 'healthy'
	| 'degraded'
	| 'unhealthy'
	| 'asleep'
	| 'not-live'
	| 'unknown';

export interface AppsApprovalRecord {
	readonly approved: boolean;
	readonly approvedBy: string;
	readonly environment: string;
	readonly version: string;
	readonly approvedAt?: string;
}

export interface AppsEnvironmentSource {
	readonly environment: string;
	readonly address: string;
	readonly version: string;
	readonly health: AppsHealthStatus;
	readonly live?: boolean;
	readonly asleep?: boolean;
	readonly secureBrowser?: boolean;
}

export interface AppsProjectRecord {
	readonly id: string;
	readonly name: string;
	readonly ownerId: string;
	readonly memberIds: readonly string[];
	readonly allowedHosts?: readonly string[];
	readonly shownInHub?: boolean;
	readonly revision: string;
	readonly environments: readonly AppsEnvironmentSource[];
	readonly builds?: readonly AppsBuildSource[];
}

export interface AppsEnvironmentSummary {
	readonly order: number;
	readonly environment: string;
	readonly address: string | null;
	readonly version: string;
	readonly health: AppsHealthStatus;
	readonly live: boolean;
	readonly asleep: boolean;
	readonly secureBrowser: boolean;
}

export interface AppsAddressVersionHealth {
	readonly projectId: string;
	readonly revision: string;
	readonly environmentsInOrder: readonly AppsEnvironmentSummary[];
	readonly byEnvironment: Readonly<
		Record<
			string,
			{
				readonly address: string | null;
				readonly version: string;
				readonly health: AppsHealthStatus;
			}
		>
	>;
}

export interface AppsHealthCheckInput {
	readonly environment: string;
	readonly address: string;
	readonly version: string;
	readonly health: AppsHealthStatus;
}

export interface AppsEnvironmentCheckReport {
	readonly checks: readonly (AppsHealthCheckInput & { readonly healthy: boolean })[];
	readonly byEnvironment: Readonly<
		Record<string, AppsHealthCheckInput & { readonly healthy: boolean }>
	>;
	readonly checkedCount: number;
	readonly healthyCount: number;
	readonly allHealthy: boolean;
	readonly status: 'healthy' | 'degraded' | 'unhealthy';
}

export interface AppsReleaseIntent {
	readonly action: 'open' | 'start' | 'release';
	readonly method: 'POST';
	readonly endpoint: string;
	readonly projectId: string;
	readonly environment: string;
	readonly sourceEnvironment: string | null;
	readonly versionToRelease: string;
	readonly previousVersion: string | null;
	readonly expectedRevision: string;
	readonly currentRevision: string;
	readonly idempotencyKey: string;
	readonly approvedBy: string | null;
	readonly replayed: boolean;
	readonly typedIntentOnly: true;
	readonly liveCall: false;
	readonly executedProductionAction: false;
}

export interface AppsReleaseIntentInput {
	readonly project: AppsProjectRecord | null | undefined;
	readonly actorId: string | null | undefined;
	readonly action: 'open' | 'start' | 'release';
	readonly environment: string;
	readonly versionToRelease: string;
	readonly expectedRevision: string;
	readonly approval?: AppsApprovalRecord | null;
	readonly idempotencyKey?: string;
	readonly existingIntents?: Readonly<Record<string, AppsReleaseIntent>>;
}

export interface AppsReleaseOutcome {
	readonly projectId: string;
	readonly environment: string;
	readonly versionToRelease: string;
	readonly previousVersion: string | null;
	readonly liveVersion: string | null;
	readonly outcome: AppsReleaseOutcomeKind;
	readonly approvedBy: string | null;
	readonly decidedBy: string | null;
	readonly rolledBack: boolean;
	readonly restoredVersion: string | null;
	readonly errorCode: AppsServerErrorCode | null;
	readonly message: string;
	readonly expectedRevision: string;
	readonly currentRevision: string;
	readonly idempotencyKey: string;
	readonly replayed: boolean;
	readonly typedIntentOnly: true;
	readonly recordedOnly: true;
	readonly liveCall: false;
	readonly executedProductionAction: false;
}

export interface AppsReleaseOutcomeInput {
	readonly intent: AppsReleaseIntent;
	readonly newVersionStarts?: boolean;
	readonly refused?: boolean;
	readonly refusedBy?: string;
	readonly existingOutcomes?: Readonly<Record<string, AppsReleaseOutcome>>;
}

export type AppsServerResult<T> =
	| { readonly ok: true; readonly data: T }
	| {
			readonly ok: false;
			readonly code: AppsServerErrorCode;
			readonly message: string;
			readonly outcome?: AppsReleaseOutcome;
			readonly nearestOpenableVersion?: string | null;
	  };
