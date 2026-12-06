import { expect, test } from 'vitest';
import {
	MYTHOS_WORKSPACE_ID,
	MythosSecretStoreAdapter
} from '../../../src/adapters/execution-runtimes/MythosSecretStoreAdapter';
import { MythosKeyRotationService } from '../../../src/services/execution-runtimes/MythosKeyRotationService';
import { withTempDir } from '../../support/temporary';

const KEY_1 = 'sk-ant-api03-firstkey1234567890abcdefghijklm';
const KEY_2 = 'sk-ant-api03-secondkey1234567890abcdefghijkl';

function seedReceipt(store: MythosSecretStoreAdapter, expiresAt: string) {
	store.setApiKey(KEY_1);
	store.writeReceipt({
		workspaceId: MYTHOS_WORKSPACE_ID,
		orgId: '2e31626c-a1b3-44d0-b9f3-36f36b614516',
		keyId: 'key_old_1',
		keyHint: 'sk-ant-...klm',
		createdAt: '2026-12-01T00:00:00.000Z',
		expiresAt
	});
}

test('MythosKeyRotationService rotates due key, verifies readback over CA VPN, and revokes old key', async () => {
	await withTempDir('mythos-rot-', async (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		seedReceipt(store, '2026-12-08T00:00:00.000Z');
		const revoked: string[] = [];
		const verifiedWith: string[] = [];
		const service = new MythosKeyRotationService({
			store,
			verifyCanadaExit: async () => ({ containerCountry: 'CA', hostCountry: 'PT' }),
			provisionKey: async () => ({ keyId: 'key_new_2', secret: KEY_2 }),
			verifyApiKey: async (key) => {
				verifiedWith.push(key);
				return { ok: true, country: 'CA', status: 200 };
			},
			revokeKey: async (id) => {
				revoked.push(id);
			},
			now: () => Date.parse('2026-12-06T12:00:00.000Z')
		});
		const result = await service.rotate();
		expect(result.status).toBe('rotated');
		expect(store.getApiKey()).toBe(KEY_2);
		expect(verifiedWith).toEqual([KEY_2]);
		expect(revoked).toEqual(['key_old_1']);
		expect(result.receipt?.previousRevokedAt).toBe('2026-12-06T12:00:00.000Z');
	});
});

test('MythosKeyRotationService skips rotation outside renewal window unless forced', async () => {
	await withTempDir('mythos-rot-skip-', async (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		seedReceipt(store, '2026-12-13T00:00:00.000Z');
		let provisioned = false;
		const service = new MythosKeyRotationService({
			store,
			verifyCanadaExit: async () => ({ containerCountry: 'CA' }),
			provisionKey: async () => {
				provisioned = true;
				return { keyId: 'key_new_2', secret: KEY_2 };
			},
			verifyApiKey: async () => ({ ok: true, country: 'CA', status: 200 }),
			revokeKey: async () => undefined,
			now: () => Date.parse('2026-12-07T00:00:00.000Z')
		});
		expect((await service.rotate()).status).toBe('skipped');
		expect(provisioned).toBe(false);
	});
});

test('MythosKeyRotationService keeps old key unrevoked when readback verification fails', async () => {
	await withTempDir('mythos-rot-fail-', async (dir) => {
		const store = new MythosSecretStoreAdapter({ stateDir: dir, backend: 'private-file' });
		seedReceipt(store, '2026-12-07T00:00:00.000Z');
		const revoked: string[] = [];
		const service = new MythosKeyRotationService({
			store,
			verifyCanadaExit: async () => ({ containerCountry: 'CA' }),
			provisionKey: async () => ({ keyId: 'key_new_2', secret: KEY_2 }),
			verifyApiKey: async () => ({ ok: false, country: 'CA', status: 401 }),
			revokeKey: async (id) => {
				revoked.push(id);
			},
			now: () => Date.parse('2026-12-06T12:00:00.000Z')
		});
		await expect(service.rotate()).rejects.toThrow(/failed CA VPN readback/);
		expect(revoked).toEqual([]);
		expect(store.readReceipt()?.recoveryPending).toContain('key_old_1');
	});
});
