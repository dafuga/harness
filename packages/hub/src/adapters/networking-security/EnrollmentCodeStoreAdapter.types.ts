// @harness-uid u_cszcozq3zp
export interface EnrollmentCodeBinding {
	requestId: string;
	accountId: string;
	requestDigest: string;
}

export interface EnrollmentCodeRecord extends EnrollmentCodeBinding {
	codeMac: string;
	expiresAt: number;
}

export interface EnrollmentCodeAttempt extends EnrollmentCodeBinding {
	codeMac: string;
	approverId: string;
	now: number;
	confirmationExpiresAt: number;
}

export type EnrollmentCodeResult =
	| { status: 'invalid' | 'incorrect' | 'exhausted' }
	| ({ status: 'confirmed'; approverId: string; expiresAt: number } & EnrollmentCodeBinding);

export interface EnrollmentCodeStore {
	create(record: EnrollmentCodeRecord): Promise<void>;
	attempt(input: EnrollmentCodeAttempt): Promise<EnrollmentCodeResult>;
}

export interface EnrollmentCodeStoreAdapterConfig {
	/** Bound only in the independently deployed identity authority. */
	db: D1Database;
}
