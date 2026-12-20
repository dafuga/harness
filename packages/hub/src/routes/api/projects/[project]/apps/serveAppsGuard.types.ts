/** Strict client request body: approvals, refusals and outcomes are server-authoritative only. */
export interface AppsActionBody {
	readonly versionToRelease: string;
	readonly expectedRevision: string;
	readonly idempotencyKey?: string;
}

/** Strict client request body for opening a published build intent. */
export interface AppsBuildOpenBody {
	readonly expectedRevision: string;
	readonly idempotencyKey?: string;
}
