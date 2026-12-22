import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';
import { loadE2eConfigFile } from '../../packages/e2e-gate/src';
import {
	isContainerizedLinuxCheck,
	runTestFactoryE2e
} from '../../scripts/shared-checks/e2eContainerPlan';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('root harness.tester.json validates and declares container + macOS suites', async () => {
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	expect(config.version).toBe(1);
	expect(config.suites['reports-web']?.runtime).toBe('container');
	expect(config.suites['desktop-electron']?.runtime).toBe('macos-vm');
	expect(config.suites['desktop-electron']?.fallbackRuntime).toBe('macos-host');
});

test.each(['module', 'page', 'factory', 'component'])(
	'TestFactory %s uses the same configured engine',
	async (kind) => {
		const { execFileSync } = await import('node:child_process');
		const command = ['src/index.ts', 'test', 'e2e', kind, '--suite', 'reports-web', '--dry-run'];
		const plan = JSON.parse(execFileSync('bun', command, { encoding: 'utf8' }));
		expect(plan).toMatchObject({
			kind,
			hosts: ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp'],
			runtime: 'container',
			executed: false
		});
		expect(isContainerizedLinuxCheck(plan.check)).toBe(true);
		expect(plan.check.e2eContainer).toMatchObject({ cpus: 2, memoryMiB: 4096 });
		expect(
			isContainerizedLinuxCheck({ ...plan.check, command: [...plan.check.command, '--other'] })
		).toBe(false);
		expect(
			isContainerizedLinuxCheck({
				...plan.check,
				command: ['bun', 'wrong.ts', ...plan.check.command.slice(2)]
			})
		).toBe(false);
	}
);
test('Mac suites never use the Linux runner and bad requests are refused', async () => {
	await expect(runTestFactoryE2e('page', { suite: 'desktop-electron' })).rejects.toThrow(
		'macos-vm'
	);
	await expect(runTestFactoryE2e('factory', { suite: 'reports-web', cases: 'a' })).rejects.toThrow(
		'exactly one'
	);
	await expect(
		runTestFactoryE2e('page', { suite: 'hub-web', dryRun: true, seed: '0' })
	).rejects.toThrow('Invalid');
});
test('direct container runs require a trusted web worker even on dedicated Linux runners', async () => {
	const host =
		await import('../../src/commands/development-tooling/factory-command/factoryRunUiPartHost');
	const runner =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eContainerRunner');
	const trusted = vi.spyOn(host, 'isUiPartTesterHost').mockReturnValue(false);
	const launch = vi
		.spyOn(runner, 'runE2eContainerSuite')
		.mockRejectedValue(new Error('mock launch'));
	try {
		const run = () => runTestFactoryE2e('component', { suite: 'hub-web' });
		await expect(run()).rejects.toThrow('eligible host');
		expect(launch).not.toHaveBeenCalled();
		trusted.mockReturnValue(true);
		await expect(run()).rejects.toThrow('mock launch');
		expect(launch).toHaveBeenCalledTimes(1);
	} finally {
		vi.restoreAllMocks();
	}
});

/** The container check a focused `test e2e` request signs, read from its dry run. */
async function focused(suite: string, focus: string) {
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	try {
		await runTestFactoryE2e('module', { suite, focus, dryRun: true });
		return JSON.parse(log.mock.calls[0][0]).check;
	} finally {
		log.mockRestore();
	}
}

test('focused Playwright plans keep the exact spec and configuration', async () => {
	const prefix = '--config src/configs/development-tooling/shellPlaywrightConfig.ts ';
	const first = await focused('reports-web', prefix + 'explorer-shell.spec.ts');
	expect(isContainerizedLinuxCheck(first)).toBe(true);
	expect(first.command.slice(-2)).toEqual(['--focus', prefix + 'explorer-shell.spec.ts']);
	const other = await focused('reports-web', 'tests/e2e/other.spec.ts');
	expect(other.id).not.toBe(first.id);
	expect(isContainerizedLinuxCheck({ ...first, command: other.command })).toBe(false);
	for (const bad of [
		'../escape.spec.ts',
		'--config /tmp/a.ts x.spec.ts',
		'a.spec.ts && false',
		'-x.spec.ts',
		'--config custom.ts a.spec.ts'
	])
		await expect(focused('reports-web', bad)).rejects.toThrow('Invalid focus');
});

test('the guest reads an isolated focused config and the original suite remains unchanged', async () => {
	const { runE2eContainerSuite } =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eContainerRunner');
	const { withTempDir } = await import('../support/temporary');
	await withTempDir('focus-', async (artifactsDir) => {
		const focus = 'tests/e2e/example.spec.ts';
		const result = await runE2eContainerSuite(
			{ suite: 'hub-web', focus, dryRun: true, artifactsDir },
			{
				listOwnedContainers: vi.fn(),
				inspectImage: vi.fn(),
				pullImage: vi.fn(),
				runContainer: vi.fn(),
				removeContainer: vi.fn()
			}
		);
		const entry = result.dockerArgs.find((arg) => arg.startsWith('HARNESS_E2E_CONFIG=/artifacts/'));
		expect(entry).toBeDefined();
		const file = resolve(artifactsDir, entry!.split('/').at(-1)!);
		const guest = await loadE2eConfigFile(file);
		const args = ['bun', 'x', 'playwright', 'test', focus];
		expect(guest.suites['hub-web'].command.slice(-5)).toEqual(args);
		expect(guest.suites['hub-web'].command).toContain('packages/hub');
		const original = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
		expect(original.suites['hub-web'].command).not.toContain(focus);
		expect(guest.suites['reports-web']).toEqual(original.suites['reports-web']);
	});
});

test('entity preview retains only its reviewed Reports environment and config', async () => {
	const { focusedPlaywright } =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eContainerArgs');
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	const focus = '--config test/entityPreviewPlaywright.ts test/entity-preview.spec.ts';
	const entry = 'ENTITY_PREVIEW_HOME=output/entity-preview';
	expect((await focused('reports-web', focus)).e2eContainer.focus).toBe(focus);
	expect(focusedPlaywright(config.suites['reports-web'].command, focus)?.slice(5)).toEqual([
		'env',
		entry,
		'bun',
		'x',
		'playwright',
		'test',
		...focus.split(' ')
	]);
	expect(focusedPlaywright(config.suites['hub-web'].command, focus)).toBeUndefined();
});
