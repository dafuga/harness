// @harness-uid u_h2e64ogr4q
import { CompactSign, compactVerify } from 'jose';
import type { EnrollmentCodeBinding } from '../../adapters/networking-security/EnrollmentCodeStoreAdapter.types';
import { authSecrets } from '../../lib/verification-evidence/server/auth/authSecrets';
import type {
	ConfirmEnrollmentCode,
	EnrollmentCodeApprover,
	EnrollmentCodeOptions,
	SignedEnrollmentCodeResult
} from './EnrollmentCodeService.types';

const requestLifetime = 10 * 60_000;
const confirmationLifetime = 60_000;
const codeRange = 1_000_000;
const uniformLimit = Math.floor(2 ** 32 / codeRange) * codeRange;
const confirmationType = 'harness/enrollment/code-confirmation/v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Use only after the authority has authenticated the handoff or the approving device. */
export class EnrollmentCodeService {
	private readonly secrets;
	private readonly now;

	constructor(private readonly options: EnrollmentCodeOptions) {
		this.secrets = authSecrets(options.verifierSecret);
		this.now = options.now ?? Date.now;
	}

	async issue(binding: EnrollmentCodeBinding): Promise<string> {
		const expiresAt = this.now() + requestLifetime;
		const code = randomCode();
		const codeMac = await this.digest(binding, code);
		await this.options.store.create({ ...binding, codeMac, expiresAt });
		return code;
	}

	async confirm(input: ConfirmEnrollmentCode): Promise<SignedEnrollmentCodeResult> {
		if (!/^\d{6}$/.test(input.code)) return { status: 'invalid' };
		const { requestId, accountId, requestDigest, approverId } = input;
		const binding = { requestId, accountId, requestDigest };
		const codeMac = await this.digest(binding, input.code);
		const now = this.now();
		const result = await this.options.store.attempt({
			...binding,
			approverId,
			codeMac,
			now,
			confirmationExpiresAt: now + confirmationLifetime
		});
		if (result.status !== 'confirmed') return result;
		const confirmation = await new CompactSign(
			encoder.encode(confirmationClaims(result, result.expiresAt))
		)
			.setProtectedHeader({ alg: 'ES256', typ: confirmationType })
			.sign(this.options.signingKey);
		return { ...result, confirmation };
	}

	private digest(binding: EnrollmentCodeBinding, code: string): Promise<string> {
		const { requestId, accountId, requestDigest } = binding;
		return this.secrets.hash(
			'harness/enrollment/code/v1',
			JSON.stringify([requestId, accountId, requestDigest, code])
		);
	}
}

/** Verify with the pinned issuer public key and the verifier's own request and approver context. */
export async function verifyEnrollmentCodeConfirmation(
	confirmation: string,
	expected: EnrollmentCodeApprover,
	issuerKey: CryptoKey,
	now: number
): Promise<boolean> {
	if (confirmation.length > 4096 || !Number.isSafeInteger(now)) return false;
	try {
		const { payload, protectedHeader } = await compactVerify(confirmation, issuerKey, {
			algorithms: ['ES256']
		});
		if (protectedHeader.typ !== confirmationType) return false;
		const claims = decoder.decode(payload);
		const fields: unknown = JSON.parse(claims);
		if (!Array.isArray(fields)) return false;
		const expiresAt: unknown = fields[4];
		return (
			typeof expiresAt === 'number' &&
			Number.isSafeInteger(expiresAt) &&
			expiresAt > now &&
			expiresAt <= now + confirmationLifetime &&
			claims === confirmationClaims(expected, expiresAt)
		);
	} catch {
		return false;
	}
}

function confirmationClaims(binding: EnrollmentCodeApprover, expiresAt: number): string {
	const { requestId, accountId, requestDigest, approverId } = binding;
	return JSON.stringify([requestId, accountId, requestDigest, approverId, expiresAt]);
}

function randomCode(): string {
	const sample = new Uint32Array(1);
	do crypto.getRandomValues(sample);
	while (sample[0] >= uniformLimit);
	return String(sample[0] % codeRange).padStart(6, '0');
}
