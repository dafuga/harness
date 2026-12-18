// @harness-uid u_bernpjfupk
import type { JWTVerifyGetKey } from 'jose';
import type { VaultPhoneBindingRepository } from '../../repositories/accounts-access/VaultPhoneBindingRepository';

export interface PrivateBrowserPhoneBindingConfig {
	/** The protected browser's public origin. */
	origin: string;
	/** The one device id private entry is assigned to; no other id may take the binding. */
	deviceId: string;
	/** Google OAuth client of the Harness iPhone app; web client tokens are refused. */
	clientId: string;
	/** Pinned Google account ID, or the verified owner email used to pin it on first binding. */
	subject: string | { verifiedEmail: string };
	/** Google's signing keys. */
	keys: JWTVerifyGetKey;
	/** Dedicated Harness assertion verifier for the primary phone route. */
	harnessPublicKey?: string;
	repository: VaultPhoneBindingRepository;
}

export interface PrivateBrowserPhoneBindingRequest {
	deviceId: string;
	signingKey: string;
	decisionKey: string;
	decisionSignature: string;
	idToken: string;
	signature: string;
}

/** The request body as received, before the service validates it. */
export type PrivateBrowserPhoneBindingInput = unknown;
