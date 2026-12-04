import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, expect, test } from 'vitest';
import { VaultPasswordBrokerAdapter } from '../../../src/adapters/accounts-access/VaultPasswordBrokerAdapter';
import {
	createBrokerFixture,
	openVaultAddBox,
	startFakeBroker
} from '../../support/credential-vault/passwordBrokerFixture';
import { createTempDirectory } from '../../support/temporary';

const root = await createTempDirectory('vault-pwd-broker-', '/tmp');
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
	await Promise.all(closers.splice(0).map((close) => close()));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('stores a CB-VAULT-ADD-V1 sealed login verifiable by the paired phone and retrieves via X25519', async () => {
	const fx = await createBrokerFixture(root);
	closers.push(fx.close);
	const adapter = new VaultPasswordBrokerAdapter({
		socketPath: fx.socketPath,
		origin: fx.origin,
		devicesFile: fx.devicesFile,
		pollIntervalMs: 10
	});
	const receipt = await adapter.storePassword({
		site: 'x.com',
		service: 'x-com',
		account: 'nudge@example.test',
		handle: 'vault://x.com/nudge@example.test',
		password: Buffer.from('Stored-Secret!9876', 'utf8')
	});
	expect(receipt).toEqual({ referenceId: fx.addId, backend: 'broker', mock: false });

	const aad = [
		'CB-VAULT-ADD-V1',
		fx.origin,
		fx.addId,
		fx.phone.deviceId,
		fx.importFp,
		'x-com',
		'x.com',
		String(fx.expiresAt)
	];
	expect(
		openVaultAddBox(fx.importPair.privateKey, [...aad, 'preview'], fx.staged.preview!)
	).toEqual({
		username: 'nudge@example.test'
	});
	expect(openVaultAddBox(fx.importPair.privateKey, [...aad, 'login'], fx.staged.sealed!)).toEqual({
		username: 'nudge@example.test',
		password: 'Stored-Secret!9876'
	});

	const retrieved = await adapter.retrievePassword({
		site: 'x.com',
		service: 'x-com',
		account: 'nudge@example.test',
		handle: 'vault://x.com/nudge@example.test',
		action: 'chrome-fill',
		item: 'qdhj29',
		session: 'test',
		reason: 'Fill login'
	});
	try {
		expect(retrieved.referenceId).toBe(fx.reqId);
		expect(retrieved.password.toString('utf8')).toBe('Stored-Secret!9876');
	} finally {
		retrieved.password.fill(0);
	}
});

test('returns actionable guidance when paired iPhone has not published its vault-add key (HTTP 409)', async () => {
	const devicesFile = join(root, 'devices-409.json');
	writeFileSync(devicesFile, JSON.stringify({ devices: [] }));
	const socketPath = join(root, 'broker-409.sock');
	closers.push(
		await startFakeBroker(socketPath, () => ({ status: 409, json: { error: 'Open Requests' } }))
	);
	const adapter = new VaultPasswordBrokerAdapter({
		socketPath,
		origin: 'https://cb-mac.example.test',
		devicesFile
	});
	await expect(
		adapter.storePassword({
			site: 'x.com',
			service: 'x-com',
			account: 'user@example.test',
			handle: 'vault://x.com/user@example.test',
			password: Buffer.from('TestPass!1234', 'utf8')
		})
	).rejects.toThrow(/Open Harness Vault -> Requests/u);
});
