// @harness-uid u_h2e64ogr4q
import type {
	EnrollmentCodeBinding,
	EnrollmentCodeResult,
	EnrollmentCodeStore
} from '../../adapters/networking-security/EnrollmentCodeStoreAdapter.types';

export interface EnrollmentCodeOptions {
	store: EnrollmentCodeStore;
	/** Independent issuer secret, separate from Hub session and sync credentials. */
	verifierSecret: string;
	/** Non-exportable ES256 key held by the independent issuer. */
	signingKey: CryptoKey;
	now?: () => number;
}

export interface EnrollmentCodeApprover extends EnrollmentCodeBinding {
	approverId: string;
}

export interface ConfirmEnrollmentCode extends EnrollmentCodeApprover {
	code: string;
}

export type SignedEnrollmentCodeResult =
	| Exclude<EnrollmentCodeResult, { status: 'confirmed' }>
	| (Extract<EnrollmentCodeResult, { status: 'confirmed' }> & { confirmation: string });
