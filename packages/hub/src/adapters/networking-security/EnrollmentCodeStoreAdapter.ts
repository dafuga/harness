// @harness-uid u_cszcozq3zp
import type {
	EnrollmentCodeAttempt,
	EnrollmentCodeRecord,
	EnrollmentCodeResult,
	EnrollmentCodeStore,
	EnrollmentCodeStoreAdapterConfig
} from './EnrollmentCodeStoreAdapter.types';

const createCode = `INSERT INTO enrollment_codes
	(request_id, account_id, request_digest, code_mac, expires_at) VALUES (?, ?, ?, ?, ?)`;

// The compare, attempt limit and winning device share one statement. The same
// device can retry a successful submission until the original confirmation expires.
const attemptCode = `UPDATE enrollment_codes
	SET wrong_attempts = wrong_attempts + (code_mac != ?1),
		confirmed_by = CASE WHEN code_mac = ?1 THEN COALESCE(confirmed_by, ?2) END,
		confirmed_until = CASE WHEN code_mac = ?1
			THEN COALESCE(confirmed_until, MIN(expires_at, ?3)) END
	WHERE request_id = ?4 AND account_id = ?5 AND request_digest = ?6 AND expires_at > ?7
		AND ((confirmed_by IS NULL AND wrong_attempts < 5)
			OR (confirmed_by = ?2 AND code_mac = ?1 AND confirmed_until > ?7))
	RETURNING wrong_attempts, confirmed_until`;

export class EnrollmentCodeStoreAdapter implements EnrollmentCodeStore {
	constructor(private readonly config: EnrollmentCodeStoreAdapterConfig) {}

	async create(record: EnrollmentCodeRecord): Promise<void> {
		const { requestId, accountId, requestDigest, codeMac, expiresAt } = record;
		await this.config.db
			.prepare(createCode)
			.bind(requestId, accountId, requestDigest, codeMac, expiresAt)
			.run();
	}

	async attempt(input: EnrollmentCodeAttempt): Promise<EnrollmentCodeResult> {
		const { codeMac, approverId, confirmationExpiresAt, requestId, accountId, requestDigest, now } =
			input;
		const row = await this.config.db
			.prepare(attemptCode)
			.bind(codeMac, approverId, confirmationExpiresAt, requestId, accountId, requestDigest, now)
			.first<{ wrong_attempts: number; confirmed_until: number | null }>();
		if (!row) return { status: 'invalid' };
		if (row.confirmed_until === null)
			return { status: row.wrong_attempts === 5 ? 'exhausted' : 'incorrect' };
		return {
			status: 'confirmed',
			requestId,
			accountId,
			requestDigest,
			approverId,
			expiresAt: row.confirmed_until
		};
	}
}
