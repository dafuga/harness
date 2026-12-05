import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';
import { MockVaultPasswordStoreAdapter } from '../../../src/adapters/accounts-access/MockVaultPasswordStoreAdapter';
import type { VaultPasswordFillerPort } from '../../../src/adapters/accounts-access/VaultCdpPasswordFillAdapter.types';
import { VaultPasswordAuditRepository } from '../../../src/repositories/accounts-access/VaultPasswordAuditRepository';
import { VaultPasswordService } from '../../../src/services/accounts-access/VaultPasswordService';
import { createTempDirectory } from '../../support/temporary';

const root = await createTempDirectory('vault-pwd-service-', '/tmp');
afterAll(() => rmSync(root, { recursive: true, force: true }));

function fakeFiller(fieldsFilled: number) {
	const buffers: Buffer[] = [];
	const captured: string[] = [];
	const filler: VaultPasswordFillerPort = {
		preflight: vi.fn(async () => ({
			targetId: 't1',
			hostname: 'x.com',
			fieldCount: fieldsFilled,
			hasConfirmField: fieldsFilled > 1
		})),
		fill: vi.fn(async (_opts, password) => {
			buffers.push(password);
			captured.push(password.toString('utf8'));
			return { targetId: 't1', hostname: 'x.com', fieldsFilled };
		})
	};
	return { filler, buffers, captured };
}

test('generates, stores, fills, zeroes password buffer and never leaks value to receipt or audit', async () => {
	const auditDir = join(root, 'audit-1');
	const store = new MockVaultPasswordStoreAdapter({ env: { NODE_ENV: 'test' } });
	const audit = new VaultPasswordAuditRepository(auditDir);
	const signup = fakeFiller(2);
	const service = new VaultPasswordService({ store, filler: signup.filler, audit });

	const receipt = await service.createAndFill({
		site: 'x.com',
		account: 'danielfugere28+nudge@gmail.com',
		fill: 'focused',
		browser: 'http://127.0.0.1:9333',
		item: 'qdhj29',
		actor: 'codex'
	});
	const filledText = signup.captured[0];
	expect(receipt).toMatchObject({
		status: 'stored-and-filled',
		handle: 'vault://x.com/danielfugere28+nudge@gmail.com',
		fieldsFilled: 2,
		mock: true
	});
	expect(filledText).toHaveLength(24);
	expect(signup.buffers[0].every((byte) => byte === 0)).toBe(true);
	expect(JSON.stringify(receipt)).not.toContain(filledText);
	expect(readFileSync(join(auditDir, 'password-audit.jsonl'), 'utf8')).not.toContain(filledText);

	const login = fakeFiller(1);
	const loginReceipt = await new VaultPasswordService({
		store,
		filler: login.filler,
		audit
	}).fillExisting({
		handle: receipt.handle,
		fill: 'focused',
		browser: 'http://127.0.0.1:9333',
		item: 'qdhj29'
	});
	expect(loginReceipt.status).toBe('filled');
	expect(login.captured[0]).toBe(filledText);
	expect(login.buffers[0].every((byte) => byte === 0)).toBe(true);
	expect(JSON.stringify(loginReceipt)).not.toContain(filledText);
});

test('preflights browser before storing so invalid field never prompts or mutates Vault', async () => {
	const store = new MockVaultPasswordStoreAdapter({ env: { NODE_ENV: 'test' } });
	const storeSpy = vi.spyOn(store, 'storePassword');
	const filler: VaultPasswordFillerPort = {
		preflight: vi.fn(async () => {
			throw new Error('Focused element is not a masked password field.');
		}),
		fill: vi.fn()
	};
	const service = new VaultPasswordService({
		store,
		filler,
		audit: new VaultPasswordAuditRepository(join(root, 'audit-preflight'))
	});
	await expect(
		service.createAndFill({
			site: 'x.com',
			account: 'user@example.test',
			fill: 'focused',
			browser: 'http://127.0.0.1:9333'
		})
	).rejects.toThrow(/masked password field/u);
	expect(storeSpy).not.toHaveBeenCalled();
	expect(store.hasHandle('vault://x.com/user@example.test')).toBe(false);
});
