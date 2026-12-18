import { phone } from './private-browser-phone-binding.fixture';
import { createHash, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportSPKI, generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { VaultPhoneBindingRepository } from '../../../src/repositories/accounts-access/VaultPhoneBindingRepository';
import { PrivateBrowserPhoneBindingService } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneBindingService';
import type { Claims, Phone } from './private-browser-phone-binding.test.types';

let origin = 'https://browser.example.test';
const clientId = 'ios-client.apps.googleusercontent.com';
const subject = 'google-subject-1';
let google: { publicKey: CryptoKey; privateKey: CryptoKey };
let directory = '';

beforeAll(async () => {
	google = await generateKeyPair('RS256');
});
beforeEach(() => {
	origin = 'https://browser.example.test';
	directory = mkdtempSync(join(tmpdir(), 'phone-bind-service-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

function service(owner: string | { verifiedEmail: string } = subject) {
	return new PrivateBrowserPhoneBindingService({
		origin,
		deviceId: 'iphone',
		clientId,
		subject: owner,
		keys: async () => google.publicKey,
		repository: new VaultPhoneBindingRepository(join(directory, 'phone.json'))
	});
}

async function request(
	device: Phone,
	claims: Claims = {},
	prover: KeyObject = device.privateKey,
	proof?: string
) {
	const issued = Math.floor(Date.now() / 1000) - (claims.age ?? 0);
	const nonce =
		claims.nonce ?? service().nonce(device.deviceId, device.signingKey, device.decisionKey);
	const idToken =
		proof ??
		(await new SignJWT({ nonce, email: claims.email, email_verified: claims.verified })
			.setProtectedHeader({ alg: 'RS256' })
			.setIssuer(claims.iss ?? 'https://accounts.google.com')
			.setAudience(claims.aud ?? clientId)
			.setSubject(claims.sub ?? subject)
			.setIssuedAt(issued)
			.setExpirationTime(issued + 3600)
			.sign(claims.signer ?? google.privateKey));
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

test('PrivateBrowserPhoneBindingService binds the phone signed into the pinned account', async () => {
	const device = phone();
	const bound = {
		id: 'iphone',
		role: 'approver',
		signingKey: device.signingKey,
		decisionKey: device.decisionKey
	};
	expect(await service().bind(await request(device))).toEqual(bound);
	expect(await service().bind(await request(device))).toEqual(bound);
	expect(service().bound()).toEqual(bound);
});

test('only the original phone can upgrade a legacy binding, and both signatures are required', async () => {
	const device = phone();
	const record = new VaultPhoneBindingRepository(join(directory, 'phone.json'));
	record.save({ id: device.deviceId, role: 'approver', signingKey: device.signingKey });
	expect(service().bound()).toBeUndefined();
	const attempt = await request(device);
	await expect(
		service().bind({ ...attempt, decisionSignature: attempt.signature })
	).rejects.toMatchObject({ status: 401 });
	await expect(service().bind(await request(phone()))).rejects.toMatchObject({ status: 409 });
	await expect(service().bind({ ...attempt, decisionKey: undefined })).rejects.toMatchObject({
		status: 400
	});
	await service().bind(attempt);
	expect(service().bound()?.decisionKey).toBe(device.decisionKey);
	const other = phone();
	await expect(
		service().bind(
			await request({
				...device,
				decisionKey: other.decisionKey,
				decisionPrivateKey: other.decisionPrivateKey
			})
		)
	).rejects.toMatchObject({ status: 409 });
	expect(service().bound()?.decisionKey).toBe(device.decisionKey);
});

test('PrivateBrowserPhoneBindingService refuses a second phone after the first bind', async () => {
	const device = phone();
	await service().bind(await request(device));
	await expect(service().bind(await request(phone('intruder')))).rejects.toMatchObject({
		status: 401
	});
	await expect(service().bind(await request(phone('iphone')))).rejects.toMatchObject({
		status: 409
	});
	expect(service().bound()?.signingKey).toBe(device.signingKey);
});

test.each<[string, Claims]>([
	['another Google account', { sub: 'someone-else' }],
	['a token for the web client', { aud: 'web-client.apps.googleusercontent.com' }],
	['another issuer', { iss: 'https://issuer.example.test' }],
	['a nonce chosen for another key', { nonce: 'picked-by-a-web-page' }],
	['a token older than ten minutes', { age: 11 * 60 }]
])('PrivateBrowserPhoneBindingService refuses %s', async (_name, claims) => {
	await expect(service().bind(await request(phone(), claims))).rejects.toMatchObject({
		status: 401
	});
	expect(service().bound()).toBeUndefined();
});

test('PrivateBrowserPhoneBindingService refuses a token Google did not sign', async () => {
	const forged = await generateKeyPair('RS256');
	const attempt = await request(phone(), { signer: forged.privateKey });
	await expect(service().bind(attempt)).rejects.toMatchObject({ status: 401 });
	expect(service().bound()).toBeUndefined();
});

test('PrivateBrowserPhoneBindingService requires proof that the phone holds the key', async () => {
	const attempt = await request(phone(), {}, phone().privateKey);
	await expect(service().bind(attempt)).rejects.toMatchObject({ status: 401 });
	expect(service().bound()).toBeUndefined();
});

test('PrivateBrowserPhoneBindingService refuses a stolen token moved to another key', async () => {
	const victim = await request(phone());
	const thief = phone();
	const moved = await request(thief);
	await expect(service().bind({ ...moved, idToken: victim.idToken })).rejects.toMatchObject({
		status: 401
	});
});

test('PrivateBrowserPhoneBindingService refuses a malformed request', async () => {
	await expect(service().bind({ deviceId: 'iphone' })).rejects.toMatchObject({ status: 400 });
});

test('verified owner email pins the first Google subject with both phone keys across restarts', async () => {
	const device = phone();
	const email = 'owner@example.invalid';
	const bind = async (claims: Claims) =>
		service({ verifiedEmail: email }).bind(await request(device, claims));
	const valid = { email, verified: true, sub: '123456789012345' };
	for (const change of [
		{ verified: false },
		{ email: 'someone@example.invalid' },
		{ sub: 'invalid' },
		{ email: undefined }
	])
		await expect(bind({ ...valid, ...change })).rejects.toThrow();
	await expect(bind(valid)).resolves.toMatchObject({ id: 'iphone' });
	await expect(bind({ ...valid, sub: '123456789012346' })).rejects.toThrow();
	await expect(bind(valid)).resolves.toMatchObject({ id: 'iphone' });
});

test('primary requires a fresh Harness assertion for this owner and both keys', async () => {
	origin = 'https://pb-mac.novaylo.com';
	const keys = await generateKeyPair('ES256', { extractable: true });
	const broker = new PrivateBrowserPhoneBindingService({
		origin,
		deviceId: 'iphone',
		clientId,
		subject,
		keys: async () => google.publicKey,
		harnessPublicKey: await exportSPKI(keys.publicKey),
		repository: new VaultPhoneBindingRepository(join(directory, 'phone.json'))
	});
	const device = phone();
	const nonce = broker.nonce('iphone', device.signingKey, device.decisionKey);
	const issue = (sub: string, age = 0) =>
		new SignJWT({ nonce })
			.setProtectedHeader({ alg: 'ES256' })
			.setSubject(sub)
			.setIssuer('harness-phone-v1')
			.setAudience(origin)
			.setIssuedAt(Math.floor(Date.now() / 1000) - age)
			.setExpirationTime('60s')
			.sign(keys.privateKey);
	const bind = async (d: Phone, token: string) =>
		broker.bind(await request(d, {}, d.privateKey, token));
	const valid = await issue(subject);
	await expect(broker.bind(await request(device))).rejects.toThrow();
	await expect(bind(device, await issue('other'))).rejects.toThrow();
	await expect(bind(device, await issue(subject, 90))).rejects.toThrow();
	await expect(bind(phone(), valid)).rejects.toThrow();
	expect(broker.bound()).toBeUndefined();
	await expect(bind(device, valid)).resolves.toMatchObject({ id: 'iphone' });
});
