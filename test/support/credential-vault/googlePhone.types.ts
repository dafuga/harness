import type { KeyObject } from 'node:crypto';

export interface GooglePhone {
	deviceId: string;
	signingKey: string;
	privateKey: KeyObject;
	decisionKey: string;
	decisionPrivateKey: KeyObject;
}
