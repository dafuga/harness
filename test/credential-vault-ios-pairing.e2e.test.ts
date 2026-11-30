import { writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { privateBrowserPhonePaths } from '../src/services/execution-runtimes/PrivateBrowserPhoneService';
import type { PrivateBrowserPhoneOffer } from '../src/services/execution-runtimes/PrivateBrowserPhoneService.types';
import type { VaultProof } from '../src/validators/accounts-access/VaultWireValidator.types';
import { privateBrowserExecutorFixture, vaultBroker } from './support/credential-vault/broker';
import { compileNativePhone, nativePhone } from './support/credential-vault/nativePhone';
import type { PairingRelease, PairedPhone } from './credential-vault-ios-pairing.e2e.test.types';
import { randomNonce } from './support/credential-vault/phone';

// A built checkout of the reviewed credential-broker pairing release. Everything stays on loopback.
const release = process.env.HARNESS_TEST_PAIRING_RELEASE;
const origin = 'https://pb-mb2.novaylo.com';
const deviceId = 'synthetic-native-iphone';
// The pairing window may approve nothing that runs: its one action is approval-only.
const refusal = { executable: '/usr/bin/false', args: [], cwd: '/', approvalOnly: true };
const approvalOnly = { 'phone-enrollment': { actions: { confirm: refusal } } };

test.skipIf(process.platform !== 'darwin' || !release)(
	'a phone paired by the reviewed release can finish private entry on the Harness phone listener',
	async () => {
		const fixture = vaultBroker();
		const phone = nativePhone(compileNativePhone(join(fixture.state, 'phone')));
		try {
			const { signingKey } = await phone.read<{ signingKey: string }>();
			const paired = await pairThroughRelease(release!, fixture.state, phone);
			expect(paired.device).toEqual({ id: deviceId, signingKey });
			expect(paired.enrollmentProofStatus).toBe(200);
			await enterPrivately(fixture.state, { phone, device: paired.device });
		} finally {
			await phone.close();
		}
	},
	120_000
);

async function pairThroughRelease(
	directory: string,
	state: string,
	phone: ReturnType<typeof nativePhone>
) {
	const load = <T>(file: string) => import(join(directory, 'dist/src', file)) as Promise<T>;
	const { parseConfig } = await load<PairingRelease['config']>('config.js');
	const { start } = await load<PairingRelease['server']>('server.js');
	const { pair } = await load<PairingRelease['client']>('pair-client.js');
	const { encodePairQr } = await load<PairingRelease['wire']>('pair-crypto.js');
	const devicesFile = join(state, 'pairing-devices.json');
	writeFileSync(devicesFile, JSON.stringify({ devices: [] }), { mode: 0o600 });
	const webPort = await freePort();
	const socketPath = join(state, 'pairing', 'client.sock');
	const broker = await start(
		parseConfig({
			approvalOrigin: origin,
			webPort,
			socketPath,
			devicesFile,
			stateDir: join(state, 'pairing'),
			allowUnpaired: true,
			services: approvalOnly
		}),
		() => undefined
	);
	try {
		let device: PairedPhone | undefined;
		let submitted: Promise<number> | undefined;
		const user = {
			show: (qr: object) => {
				submitted = phone
					.write<object>({ scan: encodePairQr(qr), deviceId })
					.then(async (body) => (await post(webPort, '/v1/device/pair/submit', body)).status);
			},
			// The real operator command saves to the Keychain; the proof keeps only the public pin.
			save: (_origin: string, bundle: { deviceId: string; signingKey: string }) => {
				device = { id: bundle.deviceId, signingKey: bundle.signingKey };
			}
		};
		await pair(socketPath, origin, user, AbortSignal.timeout(30_000));
		expect(await submitted).toBe(200);
		const proof = await sign(phone, '/v1/device/challenge', randomNonce(), '/v1/device/requests');
		const verified = await post(webPort, '/v1/device/challenge', proof);
		return { device: device!, enrollmentProofStatus: verified.status };
	} finally {
		await broker.close();
	}
}

async function enterPrivately(
	state: string,
	run: { phone: ReturnType<typeof nativePhone>; device: PairedPhone }
) {
	const executor = await privateBrowserExecutorFixture(state, run.device, undefined, {
		origin,
		phonePort: 0
	});
	const { challenge, offer, submit } = privateBrowserPhonePaths;
	const call = <T>(path: string, body: object) => post<T>(executor.phonePort!, path, body);
	const issue = async (path: string) => {
		const proof = await sign(run.phone, challenge, randomNonce(), path);
		return (await call<{ nonce: string; expiresAt: number }>(challenge, proof)).body;
	};
	try {
		expect((await executor.agent('/private-entry'))[0]).toBe(202);
		expect((await call('/v1/device/pair/submit', {})).status).toBe(404);
		const polling = await sign(run.phone, offer, (await issue(offer)).nonce);
		const offered = await call<{ offer: PrivateBrowserPhoneOffer }>(offer, polling);
		expect(offered.status).toBe(200);
		expect(await executor.agent('/read')).toEqual([409, { error: 'Read unavailable' }]);
		const sealed = await run.phone.write<VaultProof>({
			origin,
			deviceId,
			...(await issue(submit)),
			privateOffer: offered.body.offer
		});
		expect((await call(submit, sealed)).body).toEqual({ status: 'completed' });
		expect(await executor.agent('/read')).toEqual([200, { result: 'ordinary result' }]);
	} finally {
		await executor.close();
	}
}

/** Signs with the iPhone sources; a requested path makes the payload a challenge request. */
function sign(
	phone: ReturnType<typeof nativePhone>,
	path: string,
	nonce: string,
	requested?: string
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

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer().once('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const { port } = server.address() as { port: number };
			server.close(() => resolve(port));
		});
	});
}
