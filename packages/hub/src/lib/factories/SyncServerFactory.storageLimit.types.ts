export interface SyncStorageReservation {
	db: D1Database;
	bytes: number;
	limit: number;
	now: number;
}

export interface SyncStorageRelease {
	db: D1Database;
	bytes: number;
	now: number;
}

export interface SyncStorageQuotaResult {
	allowed: boolean;
	usedBytes: number;
}

export interface SyncStorageHold {
	held: number;
}
