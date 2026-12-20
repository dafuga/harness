import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, vi } from 'vitest';
import { loadE2eConfigFile } from '../../packages/e2e-gate/src';
import { checkKey } from '../../scripts/shared-checks/checkCache';
import {
	isContainerizedLinuxCheck,
	configuredSuiteCheck,
	planContainerE2eCheck
} from '../../scripts/shared-checks/e2eContainerPlan';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('root harness.tester.json validates and declares container + macOS suites', async () => {
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	expect(config.version).toBe(1);
	expect(config.suites['reports-web']?.runtime).toBe('container');
	expect(config.suites['desktop-electron']?.runtime).toBe('macos-vm');
	expect(config.suites['desktop-electron']?.fallbackRuntime).toBe('macos-host');
});

test('planContainerE2eCheck plans container suites, rejects macOS suites, and keys cache by image+profile+seed', async () => {
	const check = await planContainerE2eCheck(REPO_ROOT, 'reports-web');
	expect(check).not.toBeNull();
	expect(isContainerizedLinuxCheck(check!)).toBe(true);

	const macCheck = await planContainerE2eCheck(REPO_ROOT, 'desktop-electron');
	expect(macCheck).toBeNull();

	const altProfile = await planContainerE2eCheck(REPO_ROOT, 'reports-web', 'bad-lte', 1);
	const altSeed = await planContainerE2eCheck(REPO_ROOT, 'reports-web', 'good-lte', 2);
	const altImage = {
		...check!,
		e2eContainer: { ...check!.e2eContainer!, image: 'ghcr.io/dafuga/harness-tester:2.0.0' }
	};
	expect(checkKey(check!)).not.toBe(checkKey(altProfile!));
	expect(checkKey(check!)).not.toBe(checkKey(altSeed!));
	expect(checkKey(check!)).not.toBe(checkKey(altImage));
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
test('Mac suites never use the Linux runner and ambiguous configuration cannot widen a focused command', async () => {
	const { runTestFactoryE2e } = await import('../../scripts/shared-checks/e2eContainerPlan');
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	const match = () => configuredSuiteCheck(config, 'packages/hub', 'bun run test:e2e');
	expect(match()?.e2eContainer?.suite).toBe('hub-web');
	expect(configuredSuiteCheck(config, 'packages/hub', 'bun run test:e2e --filter one')).toBeNull();
	config.suites.copy = config.suites['hub-web'];
	expect(match()).toBeNull();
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
test('containerized browser checks can use the NUC when MB2 is unavailable', async () => {
	const { testFactoryPlacement } = await import('../../scripts/shared-checks/checkTestFactory');
	const check = (await planContainerE2eCheck(REPO_ROOT, 'hub-web'))!;
	const placement = {
		kind: 'build' as const,
		needs_ram_gb: 4,
		needs_cores: 2,
		recommended: 'dcnuc3',
		ranked: [
			{
				node: 'dcnuc3',
				role: 'other' as const,
				status: 'ok' as const,
				fits: true,
				score: 1,
				reasons: []
			}
		]
	};
	const place = () =>
		testFactoryPlacement({ mode: 'focused', checks: [check] }, 'harbor-mbp-2', placement);
	expect(place()?.partKey).toBe('packages/hub');
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	const command = 'bun x playwright test tests/a.spec.ts';
	const spec = configuredSuiteCheck(config, 'packages/hub', command)!;
	const focused = { mode: 'focused' as const, checks: [spec] };
	const busy = { ...placement.ranked[0], status: 'busy' as const };
	const pick = (ranked: typeof placement.ranked | (typeof busy)[]) =>
		testFactoryPlacement(focused, 'harbor-mbp-2', { ...placement, ranked });
	expect(pick(placement.ranked)?.partKey).toBe(place()?.partKey);
	expect(pick([busy])).toBeUndefined();
	placement.ranked[0].fits = false;
	expect(place()).toBeUndefined();
});

test('direct container runs require a trusted web worker even on dedicated Linux runners', async () => {
	const { runTestFactoryE2e } = await import('../../scripts/shared-checks/e2eContainerPlan');
	const host =
		await import('../../src/commands/development-tooling/factory-command/factoryRunUiPartHost');
	const runner =
		await import('../../src/commands/execution-runtimes/e2e-runner/e2eContainerRunner');
	const scheduling = await import('../../scripts/shared-checks/checkScheduling');
	vi.spyOn(scheduling, 'isDedicatedRunner').mockReturnValue(true);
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

test('focused Playwright plans keep the exact spec, configuration and cache identity', async () => {
	const config = await loadE2eConfigFile(resolve(REPO_ROOT, 'harness.tester.json'));
	const plan = (suffix: string) =>
		configuredSuiteCheck(config, 'packages/reports', 'bun x playwright test ' + suffix);
	const prefix = '--config src/configs/development-tooling/shellPlaywrightConfig.ts ';
	const first = plan(prefix + 'explorer-shell.spec.ts');
	expect(first).not.toBeNull();
	expect(isContainerizedLinuxCheck(first!)).toBe(true);
	expect(first!.command.slice(-2)).toEqual(['--focus', prefix + 'explorer-shell.spec.ts']);
	const other = plan('tests/e2e/other.spec.ts')!;
	expect(other.id).not.toBe(first!.id);
	expect(checkKey(other)).not.toBe(checkKey(first!));
	expect(isContainerizedLinuxCheck({ ...first!, command: other.command })).toBe(false);
	for (const bad of [
		'../escape.spec.ts',
		'--config /tmp/a.ts x.spec.ts',
		'a.spec.ts && false',
		'-x.spec.ts',
		'--config custom.ts a.spec.ts'
	])
		expect(plan(bad)).toBeNull();
	config.suites.copy = config.suites['reports-web'];
	expect(plan('tests/a.spec.ts')).toBeNull();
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
	const plan = (prefix: string) =>
		configuredSuiteCheck(config, 'packages/reports', prefix + 'bun x playwright test ' + focus);
	const entry = 'ENTITY_PREVIEW_HOME=output/entity-preview';
	const check = plan(entry + ' ');
	expect(check?.e2eContainer?.focus).toBe(focus);
	expect(focusedPlaywright(config.suites['reports-web'].command, focus)?.slice(5)).toEqual([
		'env',
		entry,
		'bun',
		'x',
		'playwright',
		'test',
		...focus.split(' ')
	]);
	expect(plan('')).toBeNull();
	expect(plan('ENTITY_PREVIEW_HOME=/tmp/other ')).toBeNull();
	expect(focusedPlaywright(config.suites['hub-web'].command, focus)).toBeUndefined();
});
