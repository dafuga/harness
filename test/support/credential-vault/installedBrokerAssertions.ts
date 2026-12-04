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
	const fixture = installedBroker(directory, phone.deviceId);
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
