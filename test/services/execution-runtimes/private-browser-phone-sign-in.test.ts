import { rmSync } from 'node:fs';
import { request } from 'node:http';
import { generateKeyPair, type CryptoKey } from 'jose';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { VaultExecutorKeyRepository } from '../../../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { privateBrowserPhonePaths } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import {
	bindRequest,
	googlePhone,
	type GooglePhone
} from '../../support/credential-vault/googlePhone';
import {
	phoneProof,
	postPhone as post,
	signInExecutor
} from '../../support/credential-vault/signInExecutor';
import { createTempDirectorySync } from '../../support/temporary';

const origin = 'https://browser.example.test';
const subject = 'google-subject-1';
const deviceId = 'harness-iphone';
let google: { publicKey: CryptoKey; privateKey: CryptoKey };
let state = '';

beforeAll(async () => {
	google = await generateKeyPair('RS256');
});
beforeEach(() => {
	state = createTempDirectorySync('pb-signin-', '/tmp');
	new VaultExecutorKeyRepository(state).create();
});
afterEach(() => rmSync(state, { recursive: true, force: true }));
const executor = (trusted: object[] = []) =>
	signInExecutor({ state, origin, subject, deviceId, google: google.publicKey, trusted });

/** A signed request for an offer challenge, which only a trusted phone is given. */
function offerChallenge(phone: GooglePhone) {
	const scope = { path: privateBrowserPhonePaths.offer, expiresAt: Date.now() + 20_000 };
	const nonce = Buffer.alloc(32, Math.floor(Math.random() * 256)).toString('base64url');
	return phoneProof(phone, {
		origin,
		path: privateBrowserPhonePaths.challenge,
		nonce,
		body: scope
	});
}

const account = () => ({ origin, subject, google: google.privateKey });

test('a phone is trusted only after its Google sign-in, and stays trusted after a restart', async () => {
	const phone = googlePhone(deviceId);
	const first = await executor();
	try {
		const challenge = privateBrowserPhonePaths.challenge;
		expect((await post(first.phonePort!, challenge, offerChallenge(phone)))[0]).toBe(401);
		const body = await bindRequest(phone, account());
		expect(await post(first.phonePort!, '/v1/device/bind', body)).toEqual([
			200,
			{ deviceId, status: 'bound' }
		]);
		expect((await post(first.phonePort!, challenge, offerChallenge(phone)))[0]).toBe(200);
	} finally {
		await first.close();
	}
	const restarted = await executor();
	try {
		const challenge = privateBrowserPhonePaths.challenge;
		expect((await post(restarted.phonePort!, challenge, offerChallenge(phone)))[0]).toBe(200);
		const other = await bindRequest(googlePhone(deviceId), account());
		expect((await post(restarted.phonePort!, '/v1/device/bind', other))[0]).toBe(409);
	} finally {
		await restarted.close();
	}
});

test('the trust file cannot add the private entry phone when sign-in trust is on', async () => {
	const planted = googlePhone(deviceId);
	const { signingKey } = planted;
	const broker = await executor([{ id: deviceId, role: 'approver', signingKey }]);
	try {
		const reply = await post(
			broker.phonePort!,
			privateBrowserPhonePaths.challenge,
			offerChallenge(planted)
		);
		expect(reply[0]).toBe(401);
	} finally {
		await broker.close();
	}
});

test('another device name cannot take the binding, which stays open for the expected phone', async () => {
	const broker = await executor();
	try {
		const stranger = await bindRequest(googlePhone('someone-else'), account());
		expect((await post(broker.phonePort!, '/v1/device/bind', stranger))[0]).toBe(401);
		const body = await bindRequest(googlePhone(deviceId), account());
		expect((await post(broker.phonePort!, '/v1/device/bind', body))[0]).toBe(200);
	} finally {
		await broker.close();
	}
});

test('the bind route is not served on the session socket', async () => {
	const broker = await executor();
	try {
		const status = await new Promise((resolve, reject) => {
			const call = request(
				{ socketPath: broker.socket, path: '/v1/device/bind', method: 'POST' },
				(reply) => resolve(reply.resume().statusCode)
			);
			call.once('error', reject);
			call.end();
		});
		expect(status).toBe(404);
	} finally {
		await broker.close();
	}
});
