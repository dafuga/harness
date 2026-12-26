export interface TestEnv {
	DB: D1Database;
	CACHE: R2Bucket;
	ACCOUNT_SYNC: DurableObjectNamespace;
	OWNER_ID?: string;
	NON_OWNER_STORAGE_LIMIT_BYTES?: string;
}
