import { createPublicKey, verify } from 'node:crypto';
import { chmodSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { generateKeyPair, type CryptoKey } from 'jose';
import { afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import { VaultExecutorKeyRepository } from '../../../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { privateBrowserPhonePaths } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserPhoneOffer } from '../../../src/services/execution-runtimes/PrivateBrowserPhoneService.types';
import { agentRequest } from '../../support/credential-vault/broker';
import { bindRequest, googlePhone } from '../../support/credential-vault/googlePhone';
import {
	phoneProof,
	postPhone,
	signInExecutor
} from '../../support/credential-vault/signInExecutor';
import { createTempDirectorySync } from '../../support/temporary';

const origin = 'https://browser.example.test';
const subject = 'google-subject-1';
const deviceId = 'harness-iphone';
const scope = {
	executor: 'mb2-fixture',
	origin: 'https://shop.example.test',
	tabId: 'checkout-tab',
	field: 'card-form',
	fields: ['card-number', 'card-expiry'],
	recipeDigest: 'd'.repeat(64),
	action: 'pay'
};
let google: { publicKey: CryptoKey; privateKey: CryptoKey };
let state = '';

beforeAll(async () => {
	google = await generateKeyPair('RS256');
});
beforeEach(() => {
	state = createTempDirectorySync('pb-offer-', '/tmp');
});
afterEach(() => rmSync(state, { recursive: true, force: true }));

const serve = () =>
	signInExecutor({
		state,
		origin,
		subject,
		deviceId,
		google: google.publicKey,
		reviewedField: scope
	});

async function pendingOffer(port: number) {
	const phone = googlePhone(deviceId);
	const bind = await bindRequest(phone, { origin, subject, google: google.privateKey });
	await postPhone(port, '/v1/device/bind', bind);
	await agentRequest(join(state, 'agent.sock'), '/private-entry');
	const { challenge, offer } = privateBrowserPhonePaths;
	const ask = { path: offer, expiresAt: Date.now() + 20_000 };
	const first = Buffer.alloc(32, 7).toString('base64url');
	const [, issued] = await postPhone<{ nonce: string }>(
		port,
		challenge,
		phoneProof(phone, { origin, path: challenge, nonce: first, body: ask })
	);
	const query = phoneProof(phone, { origin, path: offer, nonce: issued.nonce, body: {} });
	return postPhone<{ offer: PrivateBrowserPhoneOffer; signature: string }>(port, offer, query);
}

/** The signed bytes, written out here so the format the iPhone checks cannot drift unnoticed. */
function signedBytes(offer: PrivateBrowserPhoneOffer) {
	const lines = ['CB-OFFER-V1', origin, deviceId, offer.requestId, offer.executor, offer.origin];
	lines.push(offer.tabId, offer.field, (offer.fields ?? []).join(','), offer.recipeDigest);
	lines.push(offer.action, offer.runnerPublicKey, offer.runnerFingerprint);
	lines.push(String(offer.expiresAt));
	return Buffer.from(lines.join('\n'), 'ascii');
}

function isSignedBy(publicKey: string, bytes: Buffer, signature: string) {
	const raw = Buffer.from(publicKey, 'base64url');
	const jwk = {
		kty: 'EC',
		crv: 'P-256',
		x: raw.subarray(1, 33).toString('base64url'),
		y: raw.subarray(33).toString('base64url')
	};
	const key = { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' };
	return verify('sha256', bytes, key as never, Buffer.from(signature, 'base64url'));
}

test('the executor refuses to start until the install step has made its key', async () => {
	await expect(serve()).rejects.toThrow('private browser executor key');
});

test('each offer is signed by the installed key over the whole reviewed scope', async () => {
	const publicKey = new VaultExecutorKeyRepository(state).create();
	const broker = await serve();
	try {
		const [status, reply] = await pendingOffer(broker.phonePort!);
		expect(status).toBe(200);
		expect(reply.offer).toMatchObject(scope);
		expect(isSignedBy(publicKey, signedBytes(reply.offer), reply.signature)).toBe(true);
		const swapped = { ...reply.offer, runnerPublicKey: Buffer.alloc(32, 1).toString('base64url') };
		expect(isSignedBy(publicKey, signedBytes(swapped), reply.signature)).toBe(false);
	} finally {
		await broker.close();
	}
});

test('the key is made once, stays owner-only and is refused when others can read it', async () => {
	const repository = new VaultExecutorKeyRepository(state);
	const publicKey = repository.create();
	const file = join(state, 'executor-key.pem');
	expect(Buffer.from(publicKey, 'base64url')).toHaveLength(65);
	expect(repository.create()).toBe(publicKey);
	expect(statSync(file).mode & 0o777).toBe(0o600);
	chmodSync(file, 0o640);
	await expect(serve()).rejects.toThrow('private browser executor key');
});
