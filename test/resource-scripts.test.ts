import { spawnSync } from 'node:child_process';
import { realpath, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { resourceArguments } from '../scripts/with-resources';
import { checkSteps, runSteps } from '../scripts/run-checks';
import { withTempDir } from './support/temporary';

test('cloud setup installs locked dependencies before the matching Chromium shell', () =>
	withTempDir('harness-cloud-setup-', async (fixture) => {
		const script = fileURLToPath(new URL('../scripts/cloud-setup.sh', import.meta.url));
		const root = await realpath(join(dirname(script), '..'));
		await writeFile(
			join(fixture, 'bun'),
			[
				'#!/bin/sh',
				'set -eu',
				'test "$(pwd -P)" = "$CHECKOUT"',
				'printf "%s\\n" "$*"',
				'exit "$INSTALL_STATUS"'
			].join('\n') + '\n',
			{ mode: 0o700 }
		);
		const setup = (status: string) =>
			spawnSync('sh', [script], {
				cwd: fixture,
				encoding: 'utf8',
				env: { PATH: fixture + ':/usr/bin:/bin', CHECKOUT: root, INSTALL_STATUS: status }
			});
		const dependencies = 'install --frozen-lockfile --network-concurrency 1\n';
		const result = setup('0');
		expect(result.status).toBe(0);
		expect(result.stdout).toBe(
			dependencies + 'node_modules/playwright/cli.js install --only-shell chromium\n'
		);
		const failed = setup('31');
		expect(failed.status).toBe(31);
		expect(failed.stdout).toBe(dependencies);
	}));

test('resource script preserves argv boundaries, defaults and explicit admission controls', () => {
	const command = ['sh', '-c', 'printf "%s" "$@"', '--', 'spaces ; $literal'];
	expect(resourceArguments(['agent-test', '--', ...command], {})).toEqual([
		'resources',
		'run',
		'--priority',
		'agent-test',
		'--cpus',
		'1',
		'--memory-mib',
		'2048',
		'--',
		...command
	]);
	expect(
		resourceArguments(['coding', '--', ...command], {
			HARNESS_RESOURCE_PRIORITY: 'environment',
			HARNESS_RESOURCE_CPUS: '2',
			HARNESS_RESOURCE_MEMORY_MIB: '3072'
		})
	).toEqual([
		'resources',
		'run',
		'--priority',
		'environment',
		'--cpus',
		'2',
		'--memory-mib',
		'3072',
		'--',
		...command
	]);
	expect(
		resourceArguments(['coding', '--', ...command], {
			HARNESS_RESOURCE_PRIORITY: '',
			HARNESS_RESOURCE_CPUS: '',
			HARNESS_RESOURCE_MEMORY_MIB: ''
		})
	).toEqual(resourceArguments(['coding', '--', ...command], {}));
	const fullCheck = ['bun', 'scripts/run-checks.ts', '--part', 'static-unit'];
	const managed = resourceArguments(['agent-test', '--', ...fullCheck], {});
	const separator = managed.indexOf('--');
	expect(managed.slice(separator + 1)).toEqual(fullCheck);
	expect(managed.slice(0, separator)).toContain('Full repository check');
	expect(
		resourceArguments(['agent-test', '--', 'sh', '-c', 'playwright test "$@"', '--'], {})
	).toContain('--heavy-test');
	for (const args of [[], ['coding'], ['coding', '--'], ['unknown', '--', 'true']])
		expect(() => resourceArguments(args, {})).toThrow('Usage:');
});

test('check steps report time, stop at failure and preserve the complete broad gate order', async () => {
	const invoked: string[] = [],
		lines: string[] = [];
	const run = async (name: string) => {
		invoked.push(name);
		return name === 'second' ? 7 : 0;
	};
	expect(await runSteps(['first', 'second', 'third'], run, (line) => lines.push(line))).toBe(7);
	expect(invoked).toEqual(['first', 'second']);
	expect(lines).toEqual([
		'[check 1/3] first',
		expect.stringMatching(/first: passed in [\d.]+ ms/),
		'[check 2/3] second',
		expect.stringMatching(/second: failed \(7\) in [\d.]+ ms/)
	]);
	expect(await runSteps([], run, (line) => lines.push(line))).toBe(0);
	expect(
		await runSteps(
			['broken'],
			async () => {
				throw new Error('cannot start');
			},
			(line) => lines.push(line)
		)
	).toBe(1);
	expect(lines.at(-1)).toMatch(/broken: failed \(1\) in [\d.]+ ms/);
	expect(checkSteps).toEqual([
		'check:verification-forwards',
		'check:debt-ratchets',
		'check:e2e-list',
		'check:doc-links',
		'check:feature-status',
		'format:check',
		'typecheck',
		'lint',
		'check:kernel',
		'build:kernel',
		'test:unit',
		'test:e2e',
		'build',
		'test:package',
		'audit:root',
		'units:check',
		'check:reports-source',
		'check:planning',
		'check:desktop',
		'check:collaboration',
		'check:hub',
		'check:remote',
		'check:relay',
		'check:factory-runtime',
		'check:e2e-gate',
		'check:game'
	]);
});

test('app test wrappers route through Harness and guest commands cannot recurse into a host launcher', async () => {
	const { workspacePlaywright } =
		await import('../src/commands/execution-runtimes/e2e-runner/e2eContainerArgs');
	const { readFileSync } = await import('node:fs');
	const config = JSON.parse(readFileSync('harness.tester.json', 'utf8'));
	for (const app of ['hub', 'reports', 'desktop']) {
		const scripts = JSON.parse(readFileSync('packages/' + app + '/package.json', 'utf8')).scripts;
		const name = app + '-web';
		expect(scripts['test:e2e']).toContain('test workspace ' + name + ' -- "$@"');
		const args = ['path with spaces.spec.ts', '-x', '--grep', 'a && b'];
		const guest = workspacePlaywright(config.suites[name].command, { name, args })!;
		expect(guest.slice(-args.length)).toEqual(args);
		expect(guest[2]).not.toContain('test:e2e');
		expect(guest[2]).not.toContain('a && b');
		if (app === 'desktop') expect(guest[2]).toContain('--project=chromium');
		if (app === 'reports') expect(guest[2].match(/playwright test/g)).toHaveLength(4);
	}
	expect(config.suites['desktop-electron'].runtime).toBe('macos-vm');
});

test('workspace resource wrappers start the CLI without loading compatibility exports', async () => {
	const { existsSync } = await import('node:fs');
	const { readdir, readFile } = await import('node:fs/promises');
	const wrappers: string[] = [];
	for (const name of await readdir('packages')) {
		const path = join('packages', name, 'package.json');
		if (!existsSync(path)) continue;
		const manifest = await readFile(path, 'utf8');
		const scripts = JSON.parse(manifest).scripts ?? {};
		for (const command of Object.values<string>(scripts)) {
			if (command.includes('index.ts resources run ')) wrappers.push(command);
		}
	}
	expect(wrappers.length).toBeGreaterThan(0);
	for (const wrapper of wrappers)
		expect(wrapper).toContain('bun ../../src/cli/index.ts resources run ');
});
