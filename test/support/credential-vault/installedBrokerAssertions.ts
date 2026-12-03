import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { VaultBrokerClientAdapter } from '../../../src/adapters/accounts-access/VaultBrokerClientAdapter';
import { agentRequest } from './broker';
import { installedBroker } from './installedBroker';
import { randomNonce, type FakePhone } from './phone';

export async function assertInstalledBroker(
	directory: string,
	phone: FakePhone,
	origin: string,
	trust: string
) {
	const fixture = withInstalledKey(installedBroker(directory, phone.deviceId), directory);
	const socketPath = join(directory, 'vault', 'broker.sock');
	const args = [
		'--socket',
		socketPath,
		'serve',
		'--state',
		directory,
		'--trust',
		trust,
		'--origin',
		origin
	];
	const serving = fixture.start(args);
	try {
		await serving.waitForStart();
		expect(fixture.journal()).toBe('revoked\ndisposed\n');
		const duplicate = fixture.start(args);
		expect(await duplicate.closed).toBe(1);
		expect(duplicate.stderr()).toContain('already running or cannot lock its socket');
		expect(fixture.journal()).toBe('revoked\ndisposed\n');
		expect(await agentRequest(fixture.agentSocket, '/read')).toEqual([403, { error: 'Forbidden' }]);
		const client = new VaultBrokerClientAdapter({ socketPath });
		const path = '/v1/private-browser/offer';
		const start = '/v1/private-browser/challenge';
		const proof = phone.prove(origin, start, randomNonce(), {
			path,
			expiresAt: Date.now() + 20_000
		});
		const { nonce } = await client.call<{ nonce: string }>(start, proof);
		expect(await client.call(path, phone.prove(origin, path, nonce))).toEqual({ offer: null });
	} finally {
		const code = await serving.stop();
		if (serving.stderr() === '') expect(code).toBe(0);
	}
	expect(fixture.journal()).toBe('revoked\ndisposed\nrevoked\ndisposed\n');
	expect(existsSync(socketPath)).toBe(false);
	expect(existsSync(fixture.agentSocket)).toBe(false);
	fixture.makeUnsafe();
	const unsafe = fixture.start(args);
	try {
		expect(await unsafe.closed).toBe(1);
		expect(unsafe.stderr()).toContain('Private browser driver files must be protected');
		expect(existsSync(socketPath)).toBe(false);
		expect(existsSync(fixture.agentSocket)).toBe(false);
	} finally {
		await unsafe.stop();
	}
}

/** The install step's command makes the key once and prints only its public half. */
function withInstalledKey(fixture: ReturnType<typeof installedBroker>, directory: string) {
	const publicKey = fixture.installKey(directory);
	expect(Buffer.from(publicKey, 'base64url')).toHaveLength(65);
	expect(fixture.installKey(directory)).toBe(publicKey);
	return fixture;
}

export async function assertPhoneIngress(
	port: number | undefined,
	origin: string,
	phone: FakePhone,
	expectedOffer: unknown
) {
	expect(port).toBeGreaterThan(0);
	const phoneUrl = `http://127.0.0.1:${port}`;
	const post = (route: string, value: unknown) =>
		fetch(phoneUrl + route, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(value)
		});
	const start = '/v1/private-browser/challenge';
	const path = '/v1/private-browser/offer';
	const blocked = [
		'/',
		'/v1/device/decision',
		'/v1/device/pair/submit',
		'/v1/session/requests',
		`${start}/`,
		`${start}?query=1`
	];
	expect(await Promise.all(blocked.map(async (route) => (await post(route, {})).status))).toEqual(
		blocked.map(() => 404)
	);
	expect((await fetch(phoneUrl + start)).status).toBe(404);
	const queueStart = '/v1/device/challenge';
	const queuePath = '/v1/device/requests';
	expect((await post(queueStart, { deviceId: phone.deviceId })).status).toBe(400);
	const queued = await post(
		queueStart,
		phone.prove(origin, queueStart, randomNonce(), {
			path: queuePath,
			expiresAt: Date.now() + 30_000
		})
	);
	expect(queued.status).toBe(200);
	const queue = await post(queuePath, phone.prove(origin, queuePath, (await queued.json()).nonce));
	expect(queue.status).toBe(200);
	expect(await queue.json()).toEqual({ serverTime: expect.any(Number), requests: [] });
	const challengeProof = (audience: string) =>
		phone.prove(audience, start, randomNonce(), { path, expiresAt: Date.now() + 20_000 });
	const refused = await post(start, challengeProof('https://different-origin.example.test'));
	expect(refused.status).toBe(401);
	const challenge = await post(start, challengeProof(origin));
	expect(challenge.status).toBe(200);
	const proof = phone.prove(origin, path, (await challenge.json()).nonce);
	const offer = await post(path, proof);
	expect(offer.status).toBe(200);
	expect(await offer.json()).toMatchObject({ offer: expectedOffer });
	expect((await post(path, proof)).status).toBe(401);
}
