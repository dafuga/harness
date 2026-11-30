import type { JWTVerifyGetKey } from 'jose';
import type { VaultPhoneBindingRepository } from '../../repositories/accounts-access/VaultPhoneBindingRepository';

export interface PrivateBrowserPhoneBindingConfig {
	/** The protected browser's public origin. */
	origin: string;
	/** Google OAuth client of the Harness iPhone app; web client tokens are refused. */
	clientId: string;
	/** Google's stable account id for the one person allowed to bind a phone. */
	subject: string;
	/** Google's signing keys. */
	keys: JWTVerifyGetKey;
	repository: VaultPhoneBindingRepository;
}

export interface PrivateBrowserPhoneBindingRequest {
	deviceId: string;
	signingKey: string;
	idToken: string;
	signature: string;
}
