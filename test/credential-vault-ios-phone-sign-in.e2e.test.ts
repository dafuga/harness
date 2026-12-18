import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPair, SignJWT, type CryptoKey } from 'jose';
import { afterAll, expect, test } from 'vitest';
import { VaultExecutorKeyRepository } from '../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { privateBrowserPhonePaths } from '../src/services/execution-runtimes/PrivateBrowserPhoneService';
import { harnessIphoneClientId } from '../src/workflows/accounts-access/serve-credential-broker/createPhoneSignIn';
import { agentRequest } from './support/credential-vault/broker';
import { compileNativePhone, nativePhone } from './support/credential-vault/nativePhone';
import { postPhone, signInExecutor } from './support/credential-vault/signInExecutor';
import type { VaultProof } from '../src/validators/accounts-access/VaultWireValidator.types';

// The compiled iPhone sources run their own Google sign-in against the real protected broker.
// Google is synthetic: the test reads the browser address and signs the ID token itself.
const origin = 'https://pb-mb2.novaylo.com';
const deviceId = 'harness-iphone';
const subject = 'synthetic-google-subject';
const redirect = `com.googleusercontent.apps.${harnessIphoneClientId.split('.')[0]}:/oauth2redirect`;
const root = mkdtempSync(join(tmpdir(), 'cb-sign-in-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const sha256 = (value: string) => createHash('sha256').update(value).digest('base64url');

type Phone = ReturnType<typeof nativePhone>;
interface TokenCall {
	url: string;
	method: string;
	contentType: string;
	body: string;
}

test.skipIf(process.platform !== 'darwin')(
	'the iPhone sources bind the phone through their own Google sign-in',
	async () => {
		const state = join(root, 'state');
		mkdirSync(state, { mode: 0o700 });
		const google = await generateKeyPair('RS256');
		new VaultExecutorKeyRepository(state).create();
		const setup = {
			state,
			origin,
			subject,
			deviceId,
			google: google.publicKey,
			reviewedField: {
				executor: 'mb2-fixture',
				origin: 'https://shop.example.test',
				tabId: 'checkout-tab',
				field: 'card-form',
				fields: ['card-number', 'card-expiry'],
				recipeDigest: 'd'.repeat(64),
				action: 'pay'
			}
		};
		let executor = await signInExecutor(setup);
		const phone = nativePhone(compileNativePhone(join(root, 'phone')));
		try {
			await phone.read<{ signingKey: string }>();
			await signInAndBind(phone, executor.phonePort!, google.privateKey);
			await expectEnrolled(phone, executor.phonePort!);
			await executor.close();
			executor = await signInExecutor(setup);
			await expectEnrolled(phone, executor.phonePort!);
			await agentRequest(join(state, 'agent.sock'), '/private-entry');
			await expectDecisionPin(phone, executor.phonePort!);
		} finally {
			await phone.close();
			await executor.close();
		}
	},
	240_000
);

async function signInAndBind(phone: Phone, port: number, signer: CryptoKey) {
	const primary = await phone.write<{ authorizationUrl: string }>({
		signInStart: { origin: 'https://pb-mac.novaylo.com', deviceId }
	});
	expect(new URL(primary.authorizationUrl).searchParams.get('scope')).toBe('openid email');
	const started = await phone.write<{ authorizationUrl: string }>({
		signInStart: { origin, deviceId }
	});
	const page = new URL(started.authorizationUrl);
	const asked = Object.fromEntries(page.searchParams);
	expect(`${page.origin}${page.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
	expect(asked).toMatchObject({
		client_id: harnessIphoneClientId,
		redirect_uri: redirect,
		response_type: 'code',
		scope: 'openid',
		code_challenge_method: 'S256',
		prompt: 'select_account'
	});
	await expectForeignReturnsRefused(phone, asked.state);
	const call = await phone.write<TokenCall>({
		signInReturn: { callback: `${redirect}?state=${asked.state}&code=synthetic%2Fcode` }
	});
	expectTokenCall(call, asked.code_challenge);
	const idToken = await googleToken(signer, asked.nonce);
	const reply = JSON.stringify({ id_token: idToken, access_token: 'synthetic-unused' });
	const binding = await phone.write<Record<string, string>>({ signInToken: { reply } });
	expect(Object.keys(binding).sort()).toEqual([
		'decisionKey',
		'decisionSignature',
		'deviceId',
		'idToken',
		'signature',
		'signingKey'
	]);
	expect(await postPhone(port, '/v1/device/bind', binding)).toEqual([
		200,
		{ deviceId, status: 'bound' }
	]);
}

async function expectForeignReturnsRefused(phone: Phone, state: string) {
	const refused = { error: 'Native Vault refused the request.' };
	for (const callback of [
		`${redirect}?state=another-sign-in&code=c`,
		`${redirect}?state=${state}&error=access_denied`,
		`${redirect}?state=${state}`,
		`https://attacker.example/oauth2redirect?state=${state}&code=c`
	]) {
		expect(await phone.write({ signInReturn: { callback } })).toEqual(refused);
	}
}

function expectTokenCall(call: TokenCall, challenge: string) {
	expect(call).toMatchObject({
		url: 'https://oauth2.googleapis.com/token',
		method: 'POST',
		contentType: 'application/x-www-form-urlencoded'
	});
	const form = Object.fromEntries(new URLSearchParams(call.body));
	expect(form).toMatchObject({
		client_id: harnessIphoneClientId,
		redirect_uri: redirect,
		grant_type: 'authorization_code',
		code: 'synthetic/code'
	});
	expect(Object.keys(form)).toHaveLength(5);
	expect(sha256(form.code_verifier)).toBe(challenge);
}

function googleToken(signer: CryptoKey, nonce: string) {
	return new SignJWT({ nonce })
		.setProtectedHeader({ alg: 'RS256' })
		.setIssuer('https://accounts.google.com')
		.setAudience(harnessIphoneClientId)
		.setSubject(subject)
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(signer);
}

/** The bound phone key alone now opens the private entry channel. */
async function expectEnrolled(phone: Phone, port: number) {
	const { challenge, offer } = privateBrowserPhonePaths;
	const payload = { path: offer, expiresAt: Date.now() + 20_000 };
	const proof = await phone.write<VaultProof>({
		origin,
		deviceId,
		nonce: randomBytes(32).toString('base64url'),
		expiresAt: payload.expiresAt,
		privateRequest: {
			path: challenge,
			payload: Buffer.from(JSON.stringify(payload)).toString('base64url')
		}
	});
	const [status] = await postPhone(port, challenge, proof);
	expect(status).toBe(200);
}

async function expectDecisionPin(phone: Phone, port: number) {
	const { challenge, offer, submit } = privateBrowserPhonePaths;
	async function proof(path: string, nonce: string, body: object, decision?: string) {
		return phone.write<VaultProof>({
			origin,
			deviceId,
			nonce,
			expiresAt: Date.now() + 20000,
			decision,
			privateRequest: { path, payload: Buffer.from(JSON.stringify(body)).toString('base64url') }
		});
	}
	async function issue(path: string) {
		const ask = await proof(challenge, randomBytes(32).toString('base64url'), {
			path,
			expiresAt: Date.now() + 20000
		});
		const [status, issued] = await postPhone<{ nonce: string }>(port, challenge, ask);
		expect(status).toBe(200);
		return issued.nonce;
	}
	const query = await proof(offer, await issue(offer), {});
	const [, reply] = await postPhone<{ offer: { requestId: string } }>(port, offer, query);
	const refusal = { requestId: reply.offer.requestId, decision: 'deny' };
	const wrong = await proof(submit, await issue(submit), refusal);
	expect((await postPhone(port, submit, wrong))[0]).toBe(401);
	const signed = await proof(submit, await issue(submit), refusal, 'deny');
	expect(await postPhone(port, submit, signed)).toEqual([200, { status: 'refused' }]);
}
