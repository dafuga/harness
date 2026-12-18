// @harness-uid u_bernpjfupk
import { createHash } from 'node:crypto';
import { importSPKI, jwtVerify } from 'jose';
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

const label = 'CB-PHONE-BIND-V2';
const issuers = ['https://accounts.google.com', 'accounts.google.com'];
const bindingRequest = z.strictObject({
	deviceId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/u),
	signingKey: binary(65, 65),
	decisionKey: binary(65, 65),
	decisionSignature: binary(64, 64),
	idToken: z.string().min(1).max(8192),
	signature: binary(64, 64)
});

/**
 * Trusts a phone through Daniel's Harness session on the primary browser or Google elsewhere, with no pairing code. The phone puts its
 * two public keys into the sign-in nonce, so a token cannot be moved to another key, and signs the
 * token to prove it holds both keys. The first phone to bind keeps the binding.
 */
export class PrivateBrowserPhoneBindingService {
	private readonly seal = new VaultSealAdapter();

	constructor(private readonly config: PrivateBrowserPhoneBindingConfig) {}

	bound(): VaultDevice | undefined {
		// Keep legacy records for proof of ownership, never for authorizing decisions.
		const device = this.config.repository.find();
		return device?.decisionKey ? device : undefined;
	}

	/** The nonce the phone must send to Google for this browser, device and signing key. */
	nonce(deviceId: string, signingKey: string, decisionKey: string): string {
		return this.digest([label, this.config.origin, deviceId, signingKey, decisionKey].join('\n'));
	}

	async bind(input: PrivateBrowserPhoneBindingInput): Promise<VaultDevice> {
		const checked = bindingRequest.safeParse(input);
		if (!checked.success) throw new VaultBrokerError(400, 'The phone binding request is invalid.');
		const request = checked.data;
		const expected = request.deviceId === this.config.deviceId;
		const owner = expected && this.holdsKey(request) && (await this.signedIn(request));
		if (!owner) {
			throw new VaultBrokerError(401, 'The phone sign-in could not be verified.');
		}
		const { deviceId: id, signingKey, decisionKey } = request;
		const held = this.config.repository.save(
			{ id, role: 'approver', signingKey, decisionKey },
			typeof owner === 'string' ? owner : undefined
		);
		if (held.id !== id || held.signingKey !== signingKey || held.decisionKey !== decisionKey) {
			throw new VaultBrokerError(409, 'Another phone is already bound to this browser.');
		}
		return held;
	}

	private holdsKey(request: PrivateBrowserPhoneBindingRequest): boolean {
		const { deviceId, signingKey, idToken, signature } = request;
		const fields = [
			label,
			this.config.origin,
			deviceId,
			signingKey,
			request.decisionKey,
			this.digest(idToken)
		];
		try {
			const key = this.seal.signingKey(signingKey);
			const decision = this.seal.signingKey(request.decisionKey);
			const message = Buffer.from(fields.join('\n'));
			return (
				!key.equals(decision) &&
				this.seal.isAuthentic(key, message, signature) &&
				this.seal.isAuthentic(decision, message, request.decisionSignature)
			);
		} catch {
			return false;
		}
	}

	private async verify(request: PrivateBrowserPhoneBindingRequest) {
		if (this.config.origin === 'https://pb-mac.novaylo.com') {
			const key = await importSPKI(this.config.harnessPublicKey ?? '', 'ES256');
			return jwtVerify(request.idToken, key, {
				issuer: 'harness-phone-v1',
				audience: this.config.origin,
				algorithms: ['ES256'],
				requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
				maxTokenAge: '60s'
			});
		}
		return jwtVerify(request.idToken, this.config.keys, {
			issuer: issuers,
			audience: this.config.clientId,
			subject: typeof this.config.subject === 'string' ? this.config.subject : undefined,
			algorithms: ['RS256'],
			requiredClaims: ['sub', 'iat', 'exp', 'nonce'],
			maxTokenAge: '10m'
		});
	}
	private async signedIn(request: PrivateBrowserPhoneBindingRequest): Promise<boolean | string> {
		const subject = this.config.subject;
		try {
			const { payload } = await this.verify(request);
			if (payload.nonce !== this.nonce(request.deviceId, request.signingKey, request.decisionKey))
				return false;
			if (typeof subject === 'string') return payload.sub === subject;
			if (
				!subject.verifiedEmail ||
				payload.email !== subject.verifiedEmail ||
				payload.email_verified !== true
			)
				return false;
			return (
				z
					.string()
					.regex(/^\d{10,32}$/u)
					.safeParse(payload.sub).data ?? false
			);
		} catch {
			return false;
		}
	}

	private digest(value: string): string {
		return createHash('sha256').update(value).digest('base64url');
	}
}
