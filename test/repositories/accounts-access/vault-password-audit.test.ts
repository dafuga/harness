import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { VaultPasswordAuditRepository } from '../../../src/repositories/accounts-access/VaultPasswordAuditRepository';
import { createTempDirectory } from '../../support/temporary';

const root = await createTempDirectory('vault-pwd-audit-', '/tmp');
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('VaultPasswordAuditRepository', () => {
	test('writes owner-only 0600 metadata records and strips/rejects unexpected fields', () => {
		const dir = join(root, 'audit');
		const repo = new VaultPasswordAuditRepository(dir);
		expect(repo.read()).toEqual([]);

		const canary = 'CANARY-NEVER-LOG-99887766';
		const dirtyInput = {
			action: 'new-password' as const,
			outcome: 'stored-and-filled' as const,
			actor: 'codex-session',
			item: 'qdhj29',
			site: 'x.com',
			service: 'x-com',
			account: 'danielfugere28+nudge@gmail.com',
			handle: 'vault://x.com/danielfugere28+nudge@gmail.com',
			backend: 'mock' as const,
			mock: true,
			fieldsFilled: 2,
			policyLength: 24,
			policySymbols: true,
			referenceId: 'mock-1234',
			password: canary,
			secret: canary
		};

		const entry = repo.append(dirtyInput);
		expect(entry.id).toMatch(/^[0-9a-f]{24}$/u);
		expect(entry.handle).toBe('vault://x.com/danielfugere28+nudge@gmail.com');
		expect(repo.read()).toHaveLength(1);

		const filePath = join(dir, 'password-audit.jsonl');
		const mode = statSync(filePath).mode & 0o777;
		expect(mode).toBe(0o600);
		const raw = readFileSync(filePath, 'utf8');
		expect(raw).not.toContain(canary);
		expect(raw).not.toContain('"password"');
		expect(raw).not.toContain('"secret"');
	});

	test('refuses malformed records such as non-vault handles', () => {
		const repo = new VaultPasswordAuditRepository(join(root, 'bad'));
		expect(() =>
			repo.append({
				action: 'fill-password',
				outcome: 'filled',
				actor: 'tester',
				item: 'qdhj29',
				site: 'x.com',
				service: 'x-com',
				account: 'user',
				handle: 'https://x.com/user',
				backend: 'mock',
				mock: true,
				fieldsFilled: 1
			})
		).toThrow(/malformed/u);
	});
});
