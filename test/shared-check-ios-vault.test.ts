import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { checkPlan } from '../scripts/shared-checks/checkPlanning';
import { createTempDirectorySync } from './support/temporary';

const app = 'packages/desktop/ios/App/App';
const typeScript = 'scripts/check-ios-vault-types.ts';
const compilesSwift = (source: string) => /'swiftc'/.test(source);
/** Support modules that compile Vault Swift for the tests importing them. */
const swiftDrivers = readdirSync('test/support/credential-vault')
	.filter((name) => name.endsWith('.ts'))
	.filter((name) => compilesSwift(readFileSync(`test/support/credential-vault/${name}`, 'utf8')))
	.map((name) => `'./support/credential-vault/${name.replace(/\.ts$/, '')}'`);
const compilingTests = readdirSync('test')
	.filter((name) => name.endsWith('.test.ts'))
	.map((name) => `test/${name}`)
	.filter((path) => {
		const source = readFileSync(path, 'utf8');
		const compiles =
			compilesSwift(source) || swiftDrivers.some((driver) => source.includes(driver));
		return path !== 'test/shared-check-ios-vault.test.ts' && compiles;
	})
	.sort();
const folders: string[] = [];

afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function temporary(): string {
	const folder = createTempDirectorySync('harness-ios-vault-check-');
	folders.push(folder);
	return folder;
}

function write(root: string, path: string, content: string) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), content);
}

function candidate(changed: string[]) {
	const repo = temporary();
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	const commit = (message: string) => {
		git('add', '.');
		git('-c', 'user.name=Check', '-c', 'user.email=check@example.com', 'commit', '-qm', message);
		return git('rev-parse', 'HEAD').trim();
	};
	git('init', '-q');
	write(repo, 'package.json', '{"name":"fixture"}\n');
	write(repo, typeScript, 'export {};\n');
	for (const path of compilingTests) write(repo, path, 'export {};\n');
	for (const path of changed) write(repo, path, '// before\n');
	const base = commit('Baseline');
	for (const path of changed) write(repo, path, '// after\n');
	const head = commit('Change');
	return { repo, base, commit: head, tree: git('rev-parse', 'HEAD^{tree}').trim() };
}

const commands = (plan: Awaited<ReturnType<typeof checkPlan>>) =>
	plan.checks.map((check) => check.command.join(' '));

describe('shared check of iPhone Vault Swift', () => {
	test.each([
		`${app}/Vault/Core/BrokerClient.swift`,
		`${app}/Vault/VaultApprovalCrypto.swift`,
		`${app}/Vault/Model/VaultModel+Queues.swift`,
		`${app}/Vault/Screens/InboxItem.swift`,
		'test/support/credential-vault/iosRelease.swift'
	])('on a Mac, %s is type-checked and every Swift-compiling Vault test runs', async (path) => {
		const plan = await checkPlan(candidate([path]), false, 'darwin');
		expect(plan.mode).toBe('focused');
		expect(commands(plan)).toContain(`bun ${typeScript}`);
		const run = plan.checks.find((check) => check.id === 'ios-vault:tests');
		expect(run?.command.slice(-compilingTests.length)).toEqual(compilingTests);
		expect(run?.browser).toBeFalsy();
		for (const target of compilingTests)
			expect(plan.checks.filter((check) => check.command.join(' ').includes(target))).toHaveLength(
				1
			);
	});

	test('off a Mac the Vault change stays blocked instead of passing on skipped tests', async () => {
		const plan = await checkPlan(
			candidate([`${app}/Vault/Core/BrokerClient.swift`]),
			false,
			'linux'
		);
		expect(plan.mode).toBe('unknown');
		expect(plan.reason).toContain('macOS');
	});

	test.each([
		`${app}/Vault/App/HarnessVaultPlugin.swift`,
		`${app}/Remote/RemoteCoding.swift`,
		`${app}/HarnessViewController.swift`
	])('%s, which these checks cannot cover, stays blocked', async (path) => {
		const plan = await checkPlan(
			candidate([`${app}/Vault/Core/BrokerClient.swift`, path]),
			false,
			'darwin'
		);
		expect(plan.mode).toBe('unknown');
		expect(plan.reason).toContain(`unclassified-change: file:${path}`);
	});
});

describe('what the iPhone Vault checks run', () => {
	test('the list of Vault tests is every test that compiles Swift', () => {
		expect(compilingTests).toContain('test/credential-vault-ios.e2e.test.ts');
		expect(compilingTests).toContain('test/credential-vault-release.e2e.test.ts');
		for (const path of compilingTests) expect(readFileSync(path, 'utf8')).toMatch(/Vault/);
	});

	test.skipIf(process.platform !== 'darwin')(
		'the type-check passes valid Vault Swift and rejects a type error',
		() => {
			const root = temporary();
			write(root, `${app}/Remote/RemoteCoding.swift`, 'import Foundation\n');
			write(root, `${app}/Vault/App/HarnessVaultPlugin.swift`, 'import Capacitor\n');
			const check = () =>
				spawnSync('bun', [resolve(typeScript)], { cwd: root, encoding: 'utf8' }).status;
			write(root, `${app}/Vault/Screens/Screen.swift`, 'import SwiftUI\nlet count: Int = 1\n');
			expect(check()).toBe(0);
			write(root, `${app}/Vault/Screens/Screen.swift`, 'let count: Int = "one"\n');
			expect(check()).not.toBe(0);
		},
		180_000
	);
});
