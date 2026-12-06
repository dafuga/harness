import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	keyHintOf,
	MYTHOS_WORKSPACE_ID,
	MythosSecretStoreAdapter
} from '../../../src/adapters/execution-runtimes/MythosSecretStoreAdapter';
import { withTempDir } from '../../support/temporary';

const FAKE_WORKSPACE_KEY = 'sk-ant-api03-testkey1234567890abcdefghijklmnop';
const FAKE_ADMIN_KEY = 'sk-ant-admin01-testadmin1234567890abcdefghij';

test('MythosSecretStoreAdapter stores and reads keys, NordVPN creds, and secret-free receipt', async () => {
	await withTempDir('mythos-store-', (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		expect(store.hasApiKey()).toBe(false);
		expect(store.getApiKey()).toBeNull();
		const hint = store.setApiKey(FAKE_WORKSPACE_KEY);
		expect(hint).toBe(keyHintOf(FAKE_WORKSPACE_KEY));
		expect(hint).not.toContain('testkey');
		expect(store.getApiKey()).toBe(FAKE_WORKSPACE_KEY);
		store.setNordVpnCredentials({ openvpnUser: 'svc-user', openvpnPassword: 'svc-password' });
		expect(store.getNordVpnCredentials()).toEqual({
			openvpnUser: 'svc-user',
			openvpnPassword: 'svc-password'
		});
		const receipt = store.writeReceipt({
			workspaceId: MYTHOS_WORKSPACE_ID,
			orgId: '2e31626c-a1b3-44d0-b9f3-36f36b614516',
			keyId: 'apikey_01test',
			keyHint: hint,
			createdAt: '2026-12-06T10:00:00.000Z',
			expiresAt: '2026-12-13T10:00:00.000Z'
		});
		expect(receipt.keyId).toBe('apikey_01test');
		expect(JSON.stringify(store.readReceipt())).not.toContain(FAKE_WORKSPACE_KEY);
	});
});

test('MythosSecretStoreAdapter rejects invalid formats and unsafe file permissions', async () => {
	await withTempDir('mythos-store-err-', (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		expect(() => store.setApiKey(FAKE_ADMIN_KEY)).toThrow(/Invalid Anthropic workspace API key/);
		expect(() => store.setNordVpnCredentials({ openvpnUser: 'only-user' })).toThrow();
		store.setApiKey(FAKE_WORKSPACE_KEY);
		const file = join(
			dir,
			'secrets',
			`harness.mythos.anthropic-api-key__${MYTHOS_WORKSPACE_ID}.secret`
		);
		chmodSync(file, 0o644);
		expect(() => store.getApiKey()).toThrow(/permissions/);
		writeFileSync(file, 'bad-value', { mode: 0o600 });
		chmodSync(file, 0o600);
		expect(() => store.getApiKey()).toThrow(/format validation/);
	});
});
