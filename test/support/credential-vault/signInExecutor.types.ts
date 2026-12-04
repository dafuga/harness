import type { CryptoKey } from 'jose';
import type { PrivateBrowserFieldScope } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService.types';

export interface SignInExecutorSetup {
	state: string;
	origin: string;
	subject: string;
	deviceId: string;
	/** The synthetic Google signer's public key. */
	google: CryptoKey;
	trusted?: object[];
	reviewedField?: PrivateBrowserFieldScope;
}

export interface PhoneProofRequest {
	origin: string;
	path: string;
	nonce: string;
	body: object;
}
