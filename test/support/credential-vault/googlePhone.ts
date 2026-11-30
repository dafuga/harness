import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { SignJWT, type CryptoKey } from 'jose';
import { harnessIphoneClientId } from '../../../src/workflows/accounts-access/serve-credential-broker/createPhoneSignIn';

export interface GooglePhone {
	deviceId: string;
	signingKey: string;
	privateKey: KeyObject;
}

export function googlePhone(deviceId: string): GooglePhone {
	const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = pair.publicKey.export({ format: 'jwk' });
	const point = [jwk.x!, jwk.y!].map((part) => Buffer.from(part, 'base64url'));
	const signingKey = Buffer.concat([Buffer.from([4]), ...point]).toString('base64url');
	return { deviceId, signingKey, privateKey: pair.privateKey };
}

export function phoneSignature(phone: GooglePhone, input: Buffer): string {
	const key = { key: phone.privateKey, dsaEncoding: 'ieee-p1363' as const };
	return sign('sha256', input, key).toString('base64url');
}

/** What the iPhone posts after its own Google sign-in, with a synthetic Google signer. */
export async function bindRequest(
	phone: GooglePhone,
	account: { origin: string; subject: string; google: CryptoKey }
) {
	const { deviceId, signingKey } = phone;
	const digest = (value: string) => createHash('sha256').update(value).digest('base64url');
	const fields = ['CB-PHONE-BIND-V1', account.origin, deviceId, signingKey];
	const idToken = await new SignJWT({ nonce: digest(fields.join('\n')) })
		.setProtectedHeader({ alg: 'RS256' })
		.setIssuer('https://accounts.google.com')
		.setAudience(harnessIphoneClientId)
		.setSubject(account.subject)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(account.google);
	const signature = phoneSignature(phone, Buffer.from([...fields, digest(idToken)].join('\n')));
	return { deviceId, signingKey, idToken, signature };
}
