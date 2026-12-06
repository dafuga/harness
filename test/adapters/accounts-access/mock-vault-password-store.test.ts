import { rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { MockVaultPasswordStoreAdapter } from '../../../src/adapters/accounts-access/MockVaultPasswordStoreAdapter';
import { createTempDirectory } from '../../support/temporary';

const root = await createTempDirectory('mock-vault-store-', '/tmp');
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('stores, persists with 0600 mode, updates and retrieves by canonical handle (site + account)', async () => {
	const storeFile = join(root, 'mock-vault.json');
	const store = new MockVaultPasswordStoreAdapter({ storeFile, env: { NODE_ENV: 'test' } });
	const receipt = await store.storePassword({
		site: 'x.com',
		service: 'x-com',
		account: 'nudge@example.test',
		handle: 'vault://x.com/nudge@example.test',
		password: Buffer.from('Synthetic-Mock-Pass!42', 'utf8')
	});
	expect(receipt).toMatchObject({ mock: true, backend: 'mock' });
	expect(statSync(storeFile).mode & 0o777).toBe(0o600);

	await expect(
		store.storePassword({
			site: 'x.com',
			service: 'x-com',
			account: 'nudge@example.test',
			handle: 'vault://x.com/nudge@example.test',
			password: Buffer.from('Another-Pass!99', 'utf8')
		})
	).rejects.toThrow(/already exists/u);

	const reloaded = new MockVaultPasswordStoreAdapter({ storeFile, env: { NODE_ENV: 'test' } });
	const fetched = await reloaded.retrievePassword({
		site: 'x.com',
		service: 'x-com',
		account: 'nudge@example.test',
		handle: 'vault://x.com/nudge@example.test',
		action: 'chrome-fill',
		item: 'qdhj29',
		session: 'test',
		reason: 'test'
	});
	try {
		expect(fetched.password.toString('utf8')).toBe('Synthetic-Mock-Pass!42');
	} finally {
		fetched.password.fill(0);
	}
	await expect(
		reloaded.retrievePassword({
			site: 'other.test',
			service: 'x-com',
			account: 'nudge@example.test',
			handle: 'vault://x.com/nudge@example.test',
			action: 'chrome-fill',
			item: 'qdhj29',
			session: 'test',
			reason: 'test'
		})
	).rejects.toThrow(/not found/u);
});

test('enforces production guard and supports deterministic failure fixtures', async () => {
	expect(() => new MockVaultPasswordStoreAdapter({ env: { NODE_ENV: 'production' } })).toThrow(
		/forbidden in production/u
	);
	const modes = ['denied', 'already-exists', 'missing-entry', 'expired', 'unavailable'] as const;
	for (const failureMode of modes) {
		const failing = new MockVaultPasswordStoreAdapter({ failureMode, env: { NODE_ENV: 'test' } });
		await expect(
			failing.storePassword({
				site: 'x.com',
				service: 'x-com',
				account: 'u',
				handle: 'vault://x.com/u',
				password: Buffer.from('P@ssword1234', 'utf8')
			})
		).rejects.toThrow(/\[MOCK\]/u);
	}
});
