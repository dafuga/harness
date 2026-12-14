import type { GooglePhone } from './googlePhone.types';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { SignJWT, type CryptoKey } from 'jose';
import { harnessIphoneClientId } from '../../../src/workflows/accounts-access/serve-credential-broker/createPhoneSignIn';

export type { GooglePhone } from './googlePhone.types';

export function googlePhone(deviceId: string): GooglePhone {
	const decision = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const { x, y } = decision.publicKey.export({ format: 'jwk' });
	const decisionKey = Buffer.concat([
		Buffer.from([4]),
		Buffer.from(x!, 'base64url'),
		Buffer.from(y!, 'base64url')
	]).toString('base64url');
	const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = pair.publicKey.export({ format: 'jwk' });
	const point = [jwk.x!, jwk.y!].map((part) => Buffer.from(part, 'base64url'));
	const signingKey = Buffer.concat([Buffer.from([4]), ...point]).toString('base64url');
	return {
		deviceId,
		signingKey,
		privateKey: pair.privateKey,
		decisionKey,
		decisionPrivateKey: decision.privateKey
	};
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
	const fields = ['CB-PHONE-BIND-V2', account.origin, deviceId, signingKey, phone.decisionKey];
	const idToken = await new SignJWT({ nonce: digest(fields.join('\n')) })
		.setProtectedHeader({ alg: 'RS256' })
		.setIssuer('https://accounts.google.com')
		.setAudience(harnessIphoneClientId)
		.setSubject(account.subject)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(account.google);
	const signature = phoneSignature(phone, Buffer.from([...fields, digest(idToken)].join('\n')));
	const decisionSignature = phoneSignature(
		{ ...phone, privateKey: phone.decisionPrivateKey },
		Buffer.from([...fields, digest(idToken)].join('\n'))
	);
	return {
		deviceId,
		signingKey,
		idToken,
		signature,
		decisionKey: phone.decisionKey,
		decisionSignature
	};
}
