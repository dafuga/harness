import type {
	EnrollmentDecision,
	EnrollStep
} from '../../../../../relay/src/lib/networking-security/sync/SyncEnrollments.types';

export type EnrollmentPublication = Extract<EnrollmentDecision, { kind: 'publish' }>;

export interface StoredDecision {
	approver: string;
	entry_hash: string | null;
	publication: string | null;
}

export interface MailboxReview {
	steps: EnrollStep[];
	denied?: boolean;
}
