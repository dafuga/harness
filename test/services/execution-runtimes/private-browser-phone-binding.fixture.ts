import { VaultDeviceRepository } from '../../../src/repositories/accounts-access/VaultDeviceRepository';
import { FakePhone } from '../../support/credential-vault/phone';
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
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

export function signedBinding(device: Phone, origin: string, idToken: string, prover: KeyObject) {
	const tokenDigest = createHash('sha256').update(idToken).digest('base64url');
	const fields = [
		'CB-PHONE-BIND-V2',
		origin,
		device.deviceId,
		device.signingKey,
		device.decisionKey,
		tokenDigest
	];
	const signature = sign('sha256', Buffer.from(fields.join('\n')), {
		key: prover,
		dsaEncoding: 'ieee-p1363'
	}).toString('base64url');
	const { deviceId, signingKey } = device;
	const decisionSignature = sign('sha256', Buffer.from(fields.join('\n')), {
		key: device.decisionPrivateKey,
		dsaEncoding: 'ieee-p1363'
	}).toString('base64url');
	return {
		deviceId,
		signingKey,
		idToken,
		signature,
		decisionKey: device.decisionKey,
		decisionSignature
	};
}

export function enrolledPhones(brokerOrigin: string, now: () => number) {
	const phone = new FakePhone();
	const wrongPhone = new FakePhone('other-phone');
	const devices = new VaultDeviceRepository(
		[phone, wrongPhone].map(({ deviceId, signingKey, decisionKey }) => ({
			id: deviceId,
			signingKey,
			decisionKey,
			role: 'approver'
		})),
		brokerOrigin,
		phone.seal,
		now
	);
	return { phone, wrongPhone, devices };
}
