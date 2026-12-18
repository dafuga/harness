import type { KeyObject } from 'node:crypto';
import type { CryptoKey } from 'jose';

export interface Phone {
	deviceId: string;
	signingKey: string;
	privateKey: KeyObject;
	decisionKey: string;
	decisionPrivateKey: KeyObject;
}

export interface Claims {
	email?: string;
	verified?: boolean;
	aud?: string;
	iss?: string;
	sub?: string;
	nonce?: string;
	age?: number;
	signer?: CryptoKey;
}
