// @harness-uid u_bernpjfupk
import { createHash } from 'node:crypto';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { VaultSealAdapter } from '../../adapters/accounts-access/VaultSealAdapter';
import type { VaultDevice } from '../../repositories/accounts-access/VaultDeviceRepository.types';
import { VaultBrokerError } from '../../validators/accounts-access/VaultBrokerError';
import { binary } from '../../validators/accounts-access/VaultWireValidator';
import type {
	PrivateBrowserPhoneBindingConfig,
	PrivateBrowserPhoneBindingInput,
	PrivateBrowserPhoneBindingRequest
} from './PrivateBrowserPhoneBindingService.types';

const label = 'CB-PHONE-BIND-V1';
const issuers = ['https://accounts.google.com', 'accounts.google.com'];
const bindingRequest = z.strictObject({
	deviceId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u),
	signingKey: binary(65, 65),
	idToken: z.string().min(1).max(8192),
	signature: binary(64, 64)
});

/**
 * Trusts a phone through Daniel's Google sign-in, with no pairing code. The phone puts its
 * signing key into the sign-in nonce, so a token cannot be moved to another key, and signs the
 * token to prove it holds that key. The first phone to bind keeps the binding.
 */
export class PrivateBrowserPhoneBindingService {
	private readonly seal = new VaultSealAdapter();

	constructor(private readonly config: PrivateBrowserPhoneBindingConfig) {}

	bound(): VaultDevice | undefined {
		return this.config.repository.find();
	}

	/** The nonce the phone must send to Google for this browser, device and signing key. */
	nonce(deviceId: string, signingKey: string): string {
		return this.digest([label, this.config.origin, deviceId, signingKey].join('\n'));
	}

	async bind(input: PrivateBrowserPhoneBindingInput): Promise<VaultDevice> {
		const checked = bindingRequest.safeParse(input);
		if (!checked.success) throw new VaultBrokerError(400, 'The phone binding request is invalid.');
		const request = checked.data;
		const expected = request.deviceId === this.config.deviceId;
		if (!expected || !this.holdsKey(request) || !(await this.signedIn(request))) {
			throw new VaultBrokerError(401, 'The phone sign-in could not be verified.');
		}
		const { deviceId: id, signingKey } = request;
		const held = this.config.repository.save({ id, role: 'approver', signingKey });
		if (held.id !== id || held.signingKey !== signingKey) {
			throw new VaultBrokerError(409, 'Another phone is already bound to this browser.');
		}
		return held;
	}

	private holdsKey(request: PrivateBrowserPhoneBindingRequest): boolean {
		const { deviceId, signingKey, idToken, signature } = request;
		const fields = [label, this.config.origin, deviceId, signingKey, this.digest(idToken)];
		try {
			const key = this.seal.signingKey(signingKey);
			return this.seal.isAuthentic(key, Buffer.from(fields.join('\n')), signature);
		} catch {
			return false;
		}
	}

	private async signedIn(request: PrivateBrowserPhoneBindingRequest): Promise<boolean> {
		try {
			const { payload } = await jwtVerify(request.idToken, this.config.keys, {
				issuer: issuers,
				audience: this.config.clientId,
				subject: this.config.subject,
				algorithms: ['RS256'],
				requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
				maxTokenAge: '10m'
			});
			return payload.nonce === this.nonce(request.deviceId, request.signingKey);
		} catch {
			return false;
		}
	}

	private digest(value: string): string {
		return createHash('sha256').update(value).digest('base64url');
	}
}
