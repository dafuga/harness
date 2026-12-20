import type { AppsApprovalRecord, AppsProjectRecord } from './AppsServerFactory.types';

/** Owner-scoped published build source record stored with project data. */
export interface AppsBuildSource {
	readonly version: string;
	readonly commit: string;
	readonly builtAt: string;
	readonly note: string;
	readonly address?: string | null;
	readonly openable?: boolean;
	readonly unavailableReason?: string;
}

/** Projected published build returned by GET /api/projects/[project]/apps/builds. */
export interface AppsBuildSummary {
	readonly version: string;
	readonly commit: string;
	readonly builtAt: string;
	readonly note: string;
	readonly address: string | null;
	readonly openable: boolean;
	readonly unavailableReason: string | null;
	readonly nearestOpenableVersion: string | null;
	readonly environments: readonly string[];
}

/** Owner-scoped build list response matching CompareFactory (2j02sx) schema. */
export interface AppsBuildsList {
	readonly projectId: string;
	readonly revision: string;
	readonly builds: readonly AppsBuildSummary[];
}

/** Typed build-open intent returned by POST /api/projects/[project]/apps/builds/[version]/open. */
export interface AppsBuildOpenIntent {
	readonly action: 'open';
	readonly method: 'POST';
	readonly endpoint: string;
	readonly projectId: string;
	readonly version: string;
	readonly commit: string;
	readonly address: string | null;
	readonly expectedRevision: string;
	readonly currentRevision: string;
	readonly idempotencyKey: string;
	readonly approvedBy: string | null;
	readonly replayed: boolean;
	readonly typedIntentOnly: true;
	readonly liveCall: false;
	readonly executedProductionAction: false;
}

/** Inputs accepted by prepareBuildOpenIntent. */
export interface AppsBuildOpenIntentInput {
	readonly project: AppsProjectRecord | null | undefined;
	readonly actorId: string | null | undefined;
	readonly version: string;
	readonly expectedRevision: string;
	readonly approval?: AppsApprovalRecord | null;
	readonly idempotencyKey?: string;
	readonly existingIntents?: Readonly<Record<string, AppsBuildOpenIntent>>;
}
