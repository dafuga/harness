// @harness-uid u_xae3zy5tmz
export type MockVaultFailureMode =
	| 'denied'
	| 'already-exists'
	| 'missing-entry'
	| 'expired'
	| 'unavailable';

export interface MockVaultStoredRecord {
	handle: string;
	site: string;
	service: string;
	account: string;
	passwordB64: string;
	updatedAt: string;
}

export interface MockVaultPasswordStoreConfig {
	storeFile?: string;
	failureMode?: MockVaultFailureMode;
	env?: Record<string, string | undefined>;
}
