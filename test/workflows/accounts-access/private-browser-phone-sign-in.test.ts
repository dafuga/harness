import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { generateKeyPair, type CryptoKey } from 'jose';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { VaultSealAdapter } from '../../../src/adapters/accounts-access/VaultSealAdapter';
import { privateBrowserPhonePaths } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { serveCredentialBroker } from '../../../src/workflows/accounts-access/serveCredentialBroker';
import {
	bindRequest,
	googlePhone,
	phoneSignature,
	type GooglePhone
} from '../../support/credential-vault/googlePhone';

const origin = 'https://browser.example.test';
const subject = 'google-subject-1';
const deviceId = 'harness-iphone';
let google: { publicKey: CryptoKey; privateKey: CryptoKey };
let state = '';

beforeAll(async () => {
	google = await generateKeyPair('RS256');
});
beforeEach(() => {
	state = mkdtempSync('/tmp/pb-signin-');
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

async function executor(trusted: object[] = []) {
	const trust = join(state, 'trust.json');
	writeFileSync(trust, JSON.stringify({ devices: trusted }));
	const agentUid = process.getuid?.() === 65534 ? 65533 : 65534;
	return serveCredentialBroker({
		socket: join(state, 'broker', 'broker.sock'),
		state,
		trust,
		origin,
		privateBrowserExecutor: {
			phonePort: 0,
			phoneSignIn: { subject, keys: async () => google.publicKey },
			cleanup: {
				revokeInput: async () => undefined,
				disposeForm: async () => undefined,
				verifyResult: async () => true
			},
			agent: {
				socketPath: join(state, 'agent.sock'),
				agentUid,
				peerUid: () => agentUid,
				deviceId,
				reviewedRead: async () => 'ordinary result'
			},
			reviewedField: () => undefined,
			submitField: async () => undefined
		}
	});
}

function post(port: number, path: string, value: object): Promise<[number, object]> {
	return new Promise((resolve, reject) => {
		const headers = { 'content-type': 'application/json' };
		const call = request({ port, path, method: 'POST', host: '127.0.0.1', headers }, (reply) => {
			let text = '';
			reply.setEncoding('utf8');
			reply.on('data', (chunk: string) => (text += chunk));
			reply.on('end', () => resolve([reply.statusCode!, JSON.parse(text) as object]));
		});
		call.once('error', reject);
		call.end(JSON.stringify(value));
	});
}

/** A signed request for an offer challenge, which only a trusted phone is given. */
function offerChallenge(phone: GooglePhone) {
	const scope = { path: privateBrowserPhonePaths.offer, expiresAt: Date.now() + 20_000 };
	const unsigned = {
		deviceId: phone.deviceId,
		nonce: Buffer.alloc(32, Math.floor(Math.random() * 256)).toString('base64url'),
		payload: Buffer.from(JSON.stringify(scope)).toString('base64url')
	};
	const input = new VaultSealAdapter().deviceSigningInput(
		origin,
		privateBrowserPhonePaths.challenge,
		{ ...unsigned, signature: '' }
	);
	return { ...unsigned, signature: phoneSignature(phone, input) };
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
