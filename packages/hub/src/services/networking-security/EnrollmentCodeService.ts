// @harness-uid u_h2e64ogr4q
import type {
	EnrollmentCodeBinding,
	EnrollmentCodeResult
} from '../../adapters/networking-security/EnrollmentCodeStoreAdapter.types';
import { authSecrets } from '../../lib/verification-evidence/server/auth/authSecrets';
import type { ConfirmEnrollmentCode, EnrollmentCodeOptions } from './EnrollmentCodeService.types';

const requestLifetime = 10 * 60_000;
const confirmationLifetime = 60_000;
const codeRange = 1_000_000;
const uniformLimit = Math.floor(2 ** 32 / codeRange) * codeRange;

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

	async confirm(input: ConfirmEnrollmentCode): Promise<EnrollmentCodeResult> {
		if (!/^\d{6}$/.test(input.code)) return { status: 'invalid' };
		const { requestId, accountId, requestDigest, approverId } = input;
		const binding = { requestId, accountId, requestDigest };
		const codeMac = await this.digest(binding, input.code);
		const now = this.now();
		return this.options.store.attempt({
			...binding,
			approverId,
			codeMac,
			now,
			confirmationExpiresAt: now + confirmationLifetime
		});
	}

	private digest(binding: EnrollmentCodeBinding, code: string): Promise<string> {
		const { requestId, accountId, requestDigest } = binding;
		return this.secrets.hash(
			'harness/enrollment/code/v1',
			JSON.stringify([requestId, accountId, requestDigest, code])
		);
	}
}

function randomCode(): string {
	const sample = new Uint32Array(1);
	do crypto.getRandomValues(sample);
	while (sample[0] >= uniformLimit);
	return String(sample[0] % codeRange).padStart(6, '0');
}
