export interface AppsServerReceipt {
	readonly projectId: string;
	readonly environment: string;
	readonly versionToRelease: string;
	readonly idempotencyKey: string;
	readonly newVersionStarts?: boolean;
	readonly refused?: boolean;
	readonly refusedBy?: string;
	readonly recordedAt: string;
}
