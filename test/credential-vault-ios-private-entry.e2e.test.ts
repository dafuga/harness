import { request } from 'node:http';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { VaultExecutorKeyRepository } from '../src/repositories/accounts-access/VaultExecutorKeyRepository';
import { privateBrowserPhonePaths } from '../src/services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserPhoneOffer } from '../src/services/execution-runtimes/PrivateBrowserPhoneService.types';
import type { VaultProof } from '../src/validators/accounts-access/VaultWireValidator.types';
import { privateBrowserExecutorFixture, vaultBroker } from './support/credential-vault/broker';
import { compileNativePhone, nativePhone } from './support/credential-vault/nativePhone';
import { randomNonce } from './support/credential-vault/phone';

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
			const { signingKey } = await phone.read<{ signingKey: string }>();
			await enterPrivately(fixture.state, phone, { id: deviceId, signingKey });
		} finally {
			await phone.close();
		}
	},
	120_000
);

async function enterPrivately(
	state: string,
	phone: ReturnType<typeof nativePhone>,
	device: { id: string; signingKey: string }
) {
	const executorKey = new VaultExecutorKeyRepository(state).create();
	const executor = await privateBrowserExecutorFixture(state, device, undefined, {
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
		expect((await executor.agent('/private-entry'))[0]).toBe(202);
		expect((await call('/v1/device/pair/submit', {})).status).toBe(404);
		const polling = await sign(phone, offer, undefined, (await issue(offer)).nonce);
		const offered = await call<SignedOffer>(offer, polling);
		expect(offered.status).toBe(200);
		expect(await executor.agent('/read')).toEqual([409, { error: 'Read unavailable' }]);
		const open = async (reply: object, pin?: string) =>
			phone.write<VaultProof | { error: string }>({
				origin,
				deviceId,
				...(await issue(submit)),
				offerReply: reply,
				executorKey: pin
			});
		const refused = { error: 'Native Vault refused the request.' };
		const { offer: honest, signature } = offered.body;
		const redirected = { offer: { ...honest, action: 'pay-someone-else' }, signature };
		expect(await open(redirected, executorKey)).toEqual(refused);
		expect(await open({ offer: honest }, executorKey)).toEqual(refused);
		expect(await open(offered.body)).toEqual(refused);
		expect(await open(offered.body, device.signingKey)).toEqual(refused);
		const sealed = (await open(offered.body, executorKey)) as VaultProof;
		expect((await call(submit, sealed)).body).toEqual({ status: 'completed' });
		expect(await executor.agent('/read')).toEqual([200, { result: 'ordinary result' }]);
	} finally {
		await executor.close();
	}
}

interface SignedOffer {
	offer: PrivateBrowserPhoneOffer;
	signature: string;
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
