// @harness-uid u_h2e64ogr4q
import type {
	EnrollmentCodeBinding,
	EnrollmentCodeStore
} from '../../adapters/networking-security/EnrollmentCodeStoreAdapter.types';

export interface EnrollmentCodeOptions {
	store: EnrollmentCodeStore;
	/** Independent issuer secret, separate from Hub session and sync credentials. */
	verifierSecret: string;
	now?: () => number;
}

export interface ConfirmEnrollmentCode extends EnrollmentCodeBinding {
	code: string;
	approverId: string;
}
