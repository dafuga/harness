import { generateKeyPairSync } from 'node:crypto';
import type { Phone } from './private-browser-phone-binding.test.types';
export function phone(deviceId = 'iphone'): Phone {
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
