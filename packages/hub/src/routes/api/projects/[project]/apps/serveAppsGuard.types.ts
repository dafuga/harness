/** Strict client request body: approvals, refusals and outcomes are server-authoritative only. */
export interface AppsActionBody {
	readonly versionToRelease: string;
	readonly expectedRevision: string;
	readonly idempotencyKey?: string;
}
