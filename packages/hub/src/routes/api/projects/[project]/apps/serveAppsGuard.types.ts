export interface AppsApprovalBody {
	readonly approved: boolean;
	readonly approvedBy: string;
	readonly environment: string;
	readonly version: string;
	readonly approvedAt?: string;
}

export interface AppsActionBody {
	readonly versionToRelease: string;
	readonly expectedRevision: string;
	readonly approval?: AppsApprovalBody;
	readonly idempotencyKey?: string;
	readonly newVersionStarts?: boolean;
	readonly refused?: boolean;
	readonly refusedBy?: string;
}
