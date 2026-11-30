import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { VaultPhoneBindingRepository } from '../../../src/repositories/accounts-access/VaultPhoneBindingRepository';
import { PrivateBrowserPhoneBindingService } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneBindingService';

const origin = 'https://browser.example.test';
const clientId = 'ios-client.apps.googleusercontent.com';
const subject = 'google-subject-1';
let google: { publicKey: CryptoKey; privateKey: CryptoKey };
let directory = '';

beforeAll(async () => {
	google = await generateKeyPair('RS256');
});
beforeEach(() => {
	directory = mkdtempSync(join(tmpdir(), 'phone-bind-service-'));
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

function service() {
	return new PrivateBrowserPhoneBindingService({
		origin,
		deviceId: 'iphone',
		clientId,
		subject,
		keys: async () => google.publicKey,
		repository: new VaultPhoneBindingRepository(join(directory, 'phone.json'))
	});
}

function phone(deviceId = 'iphone') {
	const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
	const jwk = pair.publicKey.export({ format: 'jwk' });
	const point = [jwk.x!, jwk.y!].map((part) => Buffer.from(part, 'base64url'));
	const signingKey = Buffer.concat([Buffer.from([4]), ...point]).toString('base64url');
	return { deviceId, signingKey, privateKey: pair.privateKey };
}

type Phone = ReturnType<typeof phone>;
interface Claims {
	aud?: string;
	iss?: string;
	sub?: string;
	nonce?: string;
	age?: number;
	signer?: CryptoKey;
}

async function request(device: Phone, claims: Claims = {}, prover: KeyObject = device.privateKey) {
	const issued = Math.floor(Date.now() / 1000) - (claims.age ?? 0);
	const nonce = claims.nonce ?? service().nonce(device.deviceId, device.signingKey);
	const idToken = await new SignJWT({ nonce })
		.setProtectedHeader({ alg: 'RS256' })
		.setIssuer(claims.iss ?? 'https://accounts.google.com')
		.setAudience(claims.aud ?? clientId)
		.setSubject(claims.sub ?? subject)
		.setIssuedAt(issued)
		.setExpirationTime(issued + 3600)
		.sign(claims.signer ?? google.privateKey);
	const tokenDigest = createHash('sha256').update(idToken).digest('base64url');
	const fields = ['CB-PHONE-BIND-V1', origin, device.deviceId, device.signingKey, tokenDigest];
	const signature = sign('sha256', Buffer.from(fields.join('\n')), {
		key: prover,
		dsaEncoding: 'ieee-p1363'
	}).toString('base64url');
	const { deviceId, signingKey } = device;
	return { deviceId, signingKey, idToken, signature };
}

test('PrivateBrowserPhoneBindingService binds the phone signed into the pinned account', async () => {
	const device = phone();
	const bound = { id: 'iphone', role: 'approver', signingKey: device.signingKey };
	expect(await service().bind(await request(device))).toEqual(bound);
	expect(await service().bind(await request(device))).toEqual(bound);
	expect(service().bound()).toEqual(bound);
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
