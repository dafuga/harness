import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { iosVaultSources } from '../scripts/check-ios-vault-types';
import { checkPlan } from '../scripts/shared-checks/checkPlanning';
import { createTempDirectorySync } from './support/temporary';

const app = 'packages/desktop/ios/App/App';
const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function repository() {
	const repo = createTempDirectorySync('harness-ios-vault-scope-');
	folders.push(repo);
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	const write = (path: string, content: string) => {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), content);
	};
	const commit = (message: string) => {
		git('add', '.');
		git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'commit', '-qm', message);
		return git('rev-parse', 'HEAD').trim();
	};
	git('init', '-q');
	return { repo, git, write, commit };
}

test('a Vault change does not select unrelated tests or browser suites', async () => {
	const { repo, git, write, commit } = repository();
	const vault = [`${app}/Vault/Screens/InboxItem.swift`, 'test/support/credential-vault/a.swift'];
	write('scripts/check-ios-vault-types.ts', 'export {};\n');
	// A test with an import nobody can resolve statically joins every selection that has a seed.
	write('test/unrelated.e2e.test.ts', "const name = 'x';\nawait import(name);\n");
	for (const path of vault) write(path, '// before\n');
	const base = commit('Baseline');
	for (const path of vault) write(path, '// after\n');
	const head = commit('Change');
	const tree = git('rev-parse', 'HEAD^{tree}').trim();

	const plan = await checkPlan({ repo, base, commit: head, tree }, false, 'darwin');

	expect(plan.mode).toBe('focused');
	expect(plan.checks.map((check) => check.id)).toEqual([
		'smoke:git',
		'ios-vault:types',
		'ios-vault:tests'
	]);
});

test('the type-check covers every Vault source except the Capacitor bridge', () => {
	const sources = iosVaultSources('.');
	expect(sources).toContain(`${app}/Remote/RemoteCoding.swift`);
	expect(sources).toContain(`${app}/Vault/Core/VaultCore.swift`);
	expect(sources).toContain(`${app}/Vault/Screens/RequestsView.swift`);
	expect(sources).not.toContain(`${app}/Vault/App/HarnessVaultPlugin.swift`);
});
