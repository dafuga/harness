import { afterEach, beforeEach, onTestFinished, test, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import type { FixtureVariable, ShellConfigModule } from './reports.config.shell-vite.test.types';
import {
	aliasSummary,
	alive,
	mediaEmissions,
	mockHangingDataChild,
	pluginNames,
	present,
	previewedAppImports,
	recordedPids,
	stopRecorded
} from './reports.config.shell-vite.cases';

const unitId = 'reports.config.shell-vite';
const variables: FixtureVariable[] = [
	'SHELL_FIXTURE_PAGE',
	'SHELL_FIXTURE_OUT',
	'SHELL_FIXTURE_DATA_TIMEOUT_MS'
];
const saved = new Map<FixtureVariable, string | undefined>();

beforeEach(() => {
	for (const name of variables) saved.set(name, process.env[name]);
});

afterEach(() => {
	for (const [name, value] of saved) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	saved.clear();
});

/** Loads the config module fresh under the given fixture variables and resolves its config. */
async function loadShellConfig(environment: Partial<Record<FixtureVariable, string>>) {
	for (const name of variables) {
		const value = environment[name];
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	vi.resetModules();
	const module =
		(await import('../../src/configs/development-tooling/shellViteConfig')) as ShellConfigModule;
	return module.default();
}

test('Resolves the default navbar fixture', async () => {
	const state = 'resolves-the-default-navbar-fixture';
	const config = await loadShellConfig({});
	const summary = {
		build: config.build,
		define: config.define,
		publicDir: config.publicDir,
		logLevel: config.logLevel,
		resolve: config.resolve ?? null,
		pluginNames: pluginNames(config),
		mediaEmissions: mediaEmissions(config)
	};
	expect(summary).toMatchObject({
		build: {
			outDir: 'output/shell-fixture/navbar',
			emptyOutDir: true,
			cssCodeSplit: false,
			lib: {
				entry: 'tests/e2e/support/shell/navbarEntry.ts',
				formats: ['iife'],
				name: 'ShellFixture',
				fileName: 'page'
			}
		},
		define: { 'process.env.NODE_ENV': '"production"' },
		publicDir: false,
		logLevel: 'warn',
		resolve: null,
		mediaEmissions: []
	});
	expect(summary.define).not.toHaveProperty('__COMPONENT_PREVIEW_DATA__');
	expect(summary.pluginNames).toContain('catalog-fixture-media');
	expect(summary.pluginNames).not.toContain('catalog-context-styles');
	expect(present('tests/e2e/support/shell/navbarEntry.ts')).toBe(true);
	recordExampleCases(
		{ unitId, symbol: 'default', state, evidence: 'examples-cases', file: `${state}.json` },
		[
			{
				name: 'default config with SHELL_FIXTURE_PAGE unset builds the navbar fixture',
				input: { SHELL_FIXTURE_PAGE: null, SHELL_FIXTURE_OUT: null },
				output: summary
			}
		]
	);
});

test('Resolves the selected fixture page and output', async () => {
	const state = 'resolves-the-selected-fixture-page-and-output';
	const override = await loadShellConfig({
		SHELL_FIXTURE_PAGE: 'activity',
		SHELL_FIXTURE_OUT: 'output/shell-fixture-check/activity'
	});
	const errors = await loadShellConfig({ SHELL_FIXTURE_PAGE: 'errors' });
	const components = await loadShellConfig({ SHELL_FIXTURE_PAGE: 'components' });
	const cases = {
		activity: { outDir: override.build?.outDir, entry: override.build?.lib },
		errors: { outDir: errors.build?.outDir, entry: errors.build?.lib },
		components: aliasSummary(components)
	};
	expect(cases.activity).toEqual({
		outDir: 'output/shell-fixture-check/activity',
		entry: {
			entry: 'tests/e2e/support/shell/activityEntry.ts',
			formats: ['iife'],
			name: 'ShellFixture',
			fileName: 'page'
		}
	});
	expect(present('tests/e2e/support/shell/activityEntry.ts')).toBe(true);
	expect(cases.errors.outDir).toBe('output/shell-fixture/errors');
	expect(present('tests/e2e/support/shell/errorsEntry.ts')).toBe(true);
	// One SvelteKit module without a stand-in fails the whole fixture build.
	const imported = previewedAppImports();
	expect(imported.map((item) => item.module)).toContain('$app/paths');
	expect(imported.filter((item) => !cases.components.aliases.includes(item.module))).toEqual([]);
	expect(cases.components.aliases).toEqual(
		[
			'$app/environment',
			'$app/forms',
			'$app/navigation',
			'$app/paths',
			'$app/state',
			'$desktop',
			'$hub',
			'$reports',
			'$shared'
		].sort()
	);
	expect(Object.values(cases.components.targetsPresent).every(Boolean)).toBe(true);
	recordExampleCases(
		{ unitId, symbol: 'default', state, evidence: 'examples-cases', file: `${state}.json` },
		[
			{
				name: 'SHELL_FIXTURE_PAGE=activity and SHELL_FIXTURE_OUT select its page entry and output',
				input: {
					SHELL_FIXTURE_PAGE: 'activity',
					SHELL_FIXTURE_OUT: 'output/shell-fixture-check/activity'
				},
				output: cases.activity
			},
			{
				name: 'SHELL_FIXTURE_PAGE=errors uses the default output directory for that page',
				input: { SHELL_FIXTURE_PAGE: 'errors' },
				output: cases.errors.outDir
			},
			{
				name: 'components page aliases the $app modules and $desktop, $shared and $reports paths',
				input: { SHELL_FIXTURE_PAGE: 'components' },
				output: cases.components
			}
		]
	);
});

test('Fails the catalog build when its data child hangs', { timeout: 30_000 }, async () => {
	const state = 'fails-the-catalog-build-when-its-data-child-hangs';
	const folder = mkdtempSync(join(tmpdir(), 'shell-catalog-hang-'));
	const pidFile = join(folder, 'pids.txt');
	mockHangingDataChild(pidFile);
	// Runs on every outcome, including a test timeout that abandons the body.
	onTestFinished(() => {
		vi.doUnmock('node:child_process');
		stopRecorded(pidFile);
		rmSync(folder, { recursive: true, force: true });
	});
	const started = Date.now();
	const outcome = await loadShellConfig({
		SHELL_FIXTURE_PAGE: 'catalog',
		SHELL_FIXTURE_DATA_TIMEOUT_MS: '1500'
	}).then(
		() => 'resolved',
		(error: Error) => error.message
	);
	const elapsed = Date.now() - started;
	const pids = recordedPids(pidFile);
	const survivors = [];
	for (const pid of pids) if (await alive(pid)) survivors.push(pid);
	expect(outcome).toMatch(/did not finish within 1500 ms/);
	expect(pids.length).toBeGreaterThanOrEqual(2);
	expect(survivors).toEqual([]);
	expect(elapsed).toBeLessThan(15_000);
	recordExampleCases(
		{ unitId, symbol: 'default', state, evidence: 'examples-cases', file: `${state}.json` },
		[
			{
				name: 'a catalog data child that never finishes fails loudly and its process tree stops',
				input: { SHELL_FIXTURE_PAGE: 'catalog', SHELL_FIXTURE_DATA_TIMEOUT_MS: '1500' },
				output: { failed: outcome !== 'resolved', processes: pids.length, survivors }
			}
		]
	);
});
