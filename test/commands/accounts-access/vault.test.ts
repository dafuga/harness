import { Command } from 'commander';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { VaultCommand } from '../../../src/commands/accounts-access/VaultCommand';
import { createTempDirectory } from '../../support/temporary';

const root = await createTempDirectory('vault-cli-cmd-', '/tmp');
afterAll(() => rmSync(root, { recursive: true, force: true }));
afterEach(() => vi.restoreAllMocks());

async function runVault(args: string[]) {
	const stdout: string[] = [];
	const stderr: string[] = [];
	vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
		stdout.push(String(line));
	});
	vi.spyOn(process.stderr, 'write').mockImplementation((chunk: string | Uint8Array) => {
		stderr.push(String(chunk));
		return true;
	});
	const program = new Command().exitOverride();
	new VaultCommand().register(program);
	await program.parseAsync(['node', 'harness', 'vault', ...args]);
	return {
		receipt: JSON.parse(stdout.at(-1) ?? '{}') as Record<string, unknown>,
		stdout: stdout.join('\n'),
		stderr: stderr.join('\n')
	};
}

test('new-password --mock stores password and never discloses it to stdout, stderr or audit log', async () => {
	const mockStore = join(root, 'mock-store.json');
	const auditDir = join(root, 'audit');
	const res = await runVault([
		'new-password',
		'--site',
		'x.com',
		'--account',
		'danielfugere28+nudge@gmail.com',
		'--length',
		'24',
		'--symbols',
		'--item',
		'qdhj29',
		'--audit-dir',
		auditDir,
		'--mock',
		'--mock-store',
		mockStore
	]);
	expect(res.receipt).toMatchObject({
		action: 'new-password',
		status: 'stored',
		handle: 'vault://x.com/danielfugere28+nudge@gmail.com',
		site: 'x.com',
		service: 'x-com',
		backend: 'mock',
		mock: true,
		fieldsFilled: 0,
		policy: { length: 24, symbols: true, sitePreset: 'x.com' }
	});
	expect(res.stderr).toContain('[MOCK]');

	const saved = JSON.parse(readFileSync(mockStore, 'utf8')) as { passwordB64: string }[];
	const actualPassword = Buffer.from(saved[0].passwordB64, 'base64').toString('utf8');
	expect(actualPassword).toHaveLength(24);
	expect(res.stdout).not.toContain(actualPassword);
	expect(res.stderr).not.toContain(actualPassword);
	expect(readFileSync(join(auditDir, 'password-audit.jsonl'), 'utf8')).not.toContain(
		actualPassword
	);
});

test('refuses --mock when NODE_ENV=production', async () => {
	const prev = process.env.NODE_ENV;
	process.env.NODE_ENV = 'production';
	try {
		await expect(
			runVault([
				'new-password',
				'--site',
				'x.com',
				'--account',
				'prod-guard@example.test',
				'--mock'
			])
		).rejects.toThrow(/forbidden in production/u);
	} finally {
		if (prev === undefined) delete process.env.NODE_ENV;
		else process.env.NODE_ENV = prev;
	}
});
