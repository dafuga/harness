import { offlinePayPal, checkCardGuards } from './support/credential-vault/paypalCard';
import { readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { VaultExecutorKeyRepository } from '../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { privateBrowserPhonePaths } from '../src/services/execution-runtimes/PrivateBrowserPhoneService';
import type { VaultProof } from '../src/validators/accounts-access/VaultWireValidator.types';
import { createOfferSigner } from '../src/workflows/accounts-access/serve-credential-broker/createOfferSigner';
import { privateBrowserExecutorFixture, vaultBroker } from './support/credential-vault/broker';
import type { SignedOffer } from './support/credential-vault/signedOffer.types';
import { compileNativePhone, nativePhone } from './support/credential-vault/nativePhone';
import { randomNonce } from './support/credential-vault/phone';
import { protectedProfileContainer } from './support/protectedProfileContainer';

// The executor trusts the compiled iPhone signer's public key directly. How the live executor
// learns that key is outside this proof. Everything stays on loopback.
const origin = 'https://pb-mb2.novaylo.com';
const deviceId = 'synthetic-native-iphone';

test.skipIf(process.platform !== 'darwin')(
	'the iPhone sources can finish private entry on the Harness phone listener',
	async () => {
		const fixture = vaultBroker();
		const phone = nativePhone(compileNativePhone(join(fixture.state, 'phone')));
		try {
			const keys = await phone.read<Record<'signingKey' | 'decisionKey', string>>();
			await enterPrivately(fixture.state, phone, { id: deviceId, ...keys });
			await enterPrivately(vaultBroker().state, phone, { id: deviceId, ...keys }, true);
		} finally {
			await phone.close();
		}
	},
	240_000
);

test.skipIf(process.platform !== 'darwin')(
	'the iPhone sources unlock the encrypted browser profile through the broker, every time',
	async () => {
		const { state } = vaultBroker();
		const phone = nativePhone(compileNativePhone(join(state, 'phone')));
		const keys = await phone.read<Record<'signingKey' | 'decisionKey', string>>();
		const browser = protectedProfileContainer(state, origin, 'harness-browser-google-slack');
		const ingress = { origin, phonePort: 0, container: browser.container };
		const device = { id: deviceId, ...keys };
		const executor = await privateBrowserExecutorFixture(state, device, undefined, ingress);
		const pinned = new VaultExecutorKeyRepository(state).create();
		const unlock = (decision?: 'deny') =>
			unlockProfile(executor.phonePort!, phone, pinned, decision);
		try {
			expect((await executor.agent('/open'))[0]).toBe(202);
			expect(await unlock()).toEqual({ status: 'completed' });
			writeFileSync(join(browser.home(), 'marker'), 'kept between sessions');
			expect((await executor.agent('/close'))[1]).toMatchObject({ saved: true });
			expect(readFileSync(browser.archive).includes('kept between sessions')).toBe(false);
			expect((await executor.agent('/open'))[0]).toBe(202);
			expect(await unlock()).toEqual({ status: 'completed' });
			expect(readFileSync(join(browser.home(), 'marker'), 'utf8')).toBe('kept between sessions');
			await executor.agent('/close');
			const saved = readFileSync(browser.archive);
			await executor.agent('/open');
			expect(await unlock('deny')).toEqual({ status: 'refused' });
			expect((await executor.agent('/status', 'GET'))[1]).toMatchObject({
				profile: { phase: 'locked', reason: 'refused' }
			});
			expect(readFileSync(browser.archive).equals(saved)).toBe(true);
		} finally {
			await executor.close();
			await phone.close();
		}
	},
	240_000
);

/** What the app does for "Unlock with Face ID" or "Refuse", over the real phone listener. */
async function unlockProfile(
	port: number,
	phone: ReturnType<typeof nativePhone>,
	pinned: string,
	decision?: 'deny'
) {
	const { challenge, offer, submit } = privateBrowserPhonePaths;
	const issue = async (path: string) => {
		const proof = await sign(phone, challenge, path);
		return (await post<{ nonce: string; expiresAt: number }>(port, challenge, proof)).body;
	};
	const polling = await sign(phone, offer, undefined, (await issue(offer)).nonce);
	const offerReply = (await post<SignedOffer>(port, offer, polling)).body;
	const seal = async (executorKey: string) =>
		phone.write<VaultProof>({
			origin,
			deviceId,
			...(await issue(submit)),
			offerReply,
			executorKey,
			decision
		});
	const unrelated = new VaultExecutorKeyRepository(vaultBroker().state).create();
	expect(await seal(unrelated)).toHaveProperty('error');
	return (await post<{ status: string }>(port, submit, await seal(pinned))).body;
}

async function enterPrivately(
	state: string,
	phone: ReturnType<typeof nativePhone>,
	device: { id: string; signingKey: string; decisionKey: string },
	card = false
) {
	const fields = card ? ['card-number', 'expiry-month', 'expiry-year', 'security-code'] : undefined;
	const executorKey = new VaultExecutorKeyRepository(state).create();
	const fixture = card ? await offlinePayPal() : undefined;
	const executor = await privateBrowserExecutorFixture(state, device, fields, {
		cardDriver: fixture?.driver,
		origin,
		phonePort: 0
	});
	const { challenge, offer, submit } = privateBrowserPhonePaths;
	const call = <T>(path: string, body: object) => post<T>(executor.phonePort!, path, body);
	const issue = async (path: string) => {
		const proof = await sign(phone, challenge, path);
		return (await call<{ nonce: string; expiresAt: number }>(challenge, proof)).body;
	};
	try {
		await fixture?.arm();
		expect((await executor.agent('/private-entry'))[0]).toBe(202);
		expect((await call('/v1/device/pair/submit', {})).status).toBe(404);
		const polling = await sign(phone, offer, undefined, (await issue(offer)).nonce);
		const offered = await call<SignedOffer>(offer, polling);
		expect([offered.status, (await executor.agent('/read'))[0]]).toEqual([200, 409]);
		const open = async (reply: object, pin?: string) =>
			phone.write<VaultProof | { error: string }>({
				origin,
				deviceId,
				...(await issue(submit)),
				offerReply: reply,
				executorKey: pin
			});
		const honest = offered.body.offer;
		await rejectUntrustedOffers(offered.body, open, [executorKey, device.signingKey]);
		if (fixture) await rejectChangedOffers(state, honest, (reply) => open(reply, executorKey));
		const sealed = (await open(offered.body, executorKey)) as VaultProof;
		expect((await call(submit, sealed)).body).toEqual({ status: 'completed' });
		expect((await call<{ status: string }>(submit, sealed)).body.status).toBe('unavailable');
		if (fixture) {
			expect(fixture.proved()).toBe(true);
			expect(await executor.agent('/status', 'GET')).toEqual([
				200,
				{ phase: 'ready', receipt: { requestId: honest.requestId, outcome: 'completed' } }
			]);
			expect((await executor.agent('/private-entry'))[0]).toBe(409);
		}
		expect(await executor.agent('/read')).toEqual([200, { result: 'ordinary result' }]);
	} finally {
		await executor.close();
		await fixture?.close();
	}
}

/** Signs with the iPhone sources; a requested path makes the payload a challenge request. */
function sign(
	phone: ReturnType<typeof nativePhone>,
	path: string,
	requested?: string,
	nonce = randomNonce()
) {
	const body = requested ? { path: requested, expiresAt: Date.now() + 20_000 } : {};
	return phone.write<VaultProof>({
		origin,
		deviceId,
		nonce,
		expiresAt: Date.now() + 20_000,
		privateRequest: { path, payload: Buffer.from(JSON.stringify(body)).toString('base64url') }
	});
}

function post<T>(port: number, path: string, value: object): Promise<{ status: number; body: T }> {
	return new Promise((resolve, reject) => {
		const headers = { host: new URL(origin).host, 'content-type': 'application/json' };
		const call = request({ port, path, method: 'POST', host: '127.0.0.1', headers }, (reply) => {
			let text = '';
			reply.setEncoding('utf8');
			reply.on('data', (chunk: string) => (text += chunk));
			reply.on('end', () => resolve({ status: reply.statusCode!, body: JSON.parse(text) as T }));
		});
		call.once('error', reject);
		call.end(JSON.stringify(value));
	});
}

test(
	'PayPal card entry defaults off and rejects form drift, cancellation and replay',
	checkCardGuards,
	60_000
);

/** The phone accepts only the whole offer, signed by the executor key it pins. */
async function rejectUntrustedOffers(
	{ offer, signature }: SignedOffer,
	open: (reply: object, pin?: string) => Promise<object>,
	[pinned, other]: string[]
) {
	const refused = { error: 'Native Vault refused the request.' };
	const redirected = { offer: { ...offer, action: 'pay-someone-else' }, signature };
	expect(await open(redirected, pinned)).toEqual(refused);
	expect(await open({ offer }, pinned)).toEqual(refused);
	expect(await open({ offer, signature })).toEqual(refused);
	expect(await open({ offer, signature }, other)).toEqual(refused);
}

/** Each change is signed again, so the phone's own scope checks refuse it, not the signature. */
async function rejectChangedOffers(
	state: string,
	offered: SignedOffer['offer'],
	open: (reply: object) => Promise<object>
) {
	const resign = createOfferSigner(state, origin);
	for (const change of [
		{ origin: 'https://other.test' },
		{ executor: 'other' },
		{ field: 'other' },
		{ tabId: 'other' },
		{ action: 'purchase' },
		{ runnerFingerprint: 'b'.repeat(64) },
		{ fields: offered.fields?.slice().reverse() },
		{ recipeDigest: 'a'.repeat(64) },
		{ expiresAt: 1 }
	]) {
		const changed = { ...offered, ...change };
		const reply = { offer: changed, signature: resign(deviceId, changed) };
		expect(await open(reply)).toEqual({ error: 'Native Vault refused the request.' });
	}
}
