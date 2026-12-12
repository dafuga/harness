import { Command } from 'commander';
import { afterEach, expect, test, vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { DesignCommand } from '../../../src/commands/planning-collaboration/DesignCommand';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';

// This dispatch test isolates the model choice. ui-plan-handoff covers the real Git binding.
vi.mock('../../../src/commands/development-tooling/factory-command/uiPlanHandoff', () => ({
	uiBuildHost: (_root: string, _out: string, inputs: Record<string, unknown>) => ({ inputs })
}));
vi.mock('../../../src/commands/development-tooling/factory-command/uiBuildReceipt', () => ({
	recordBuild: () => ({ status: 'passed' })
}));
vi.mock('../../../src/commands/development-tooling/factory-command/factoryRunRunner', () => ({
	runFactory: vi.fn(async () => ({ status: 'passed' }))
}));

afterEach(() => {
	vi.restoreAllMocks();
	vi.clearAllMocks();
	vi.unstubAllEnvs();
});

function cli() {
	const program = new Command().exitOverride().configureOutput({ writeErr: () => {} });
	const build = new BuildCommand();
	build.register(program);
	build.registerPlan(program);
	new DesignCommand().register(program);
	return program;
}

for (const [verb, factory] of Object.entries({
	design: 'UIDesignFactory',
	plan: 'UIPlanFactory',
	build: 'UIBuildFactory'
})) {
	test.each(['ui', 'page', 'component', 'feature'])(
		'%s via ' + verb + ' uses the built factory even with retired environment overrides',
		async (kind) => {
			vi.stubEnv('HARNESS_LEGACY_COMMANDS', '1');
			vi.stubEnv('HARNESS_BUILD_MOCK', '1');
			vi.spyOn(console, 'log').mockImplementation(() => {});
			await cli().parseAsync([verb, kind, 'Demo', '--mock', '--budget-usd', '1'], { from: 'user' });
			expect(runFactory).toHaveBeenCalledExactlyOnceWith(
				factory,
				expect.objectContaining({
					mock: true,
					budgetUsd: 1,
					inputs: expect.objectContaining({ name: 'Demo' })
				})
			);
		}
	);
}

test.each([
	['--design', 'UIDesignFactory'],
	['--plan', 'UIPlanFactory']
])('build component %s dispatches the requested line', async (flag, factory) => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	await cli().parseAsync(['build', 'component', 'Fixture', flag, '--mock'], { from: 'user' });
	expect(runFactory).toHaveBeenCalledExactlyOnceWith(
		factory,
		expect.objectContaining({ mock: true })
	);
});

test.each(['plan', 'design', 'build'])(
	'%s defaults to the subscription model and rejects paid provider overrides before dispatch',
	async (verb) => {
		vi.stubEnv('HARNESS_BUILD_MOCK', '0');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		await cli().parseAsync([verb, 'ui', 'Fixture'], { from: 'user' });
		expect(runFactory).toHaveBeenCalledExactlyOnceWith(
			expect.any(String),
			expect.objectContaining({ mock: false, model: 'gpt-6-luna:medium' })
		);
		await expect(
			cli().parseAsync([verb, 'ui', 'Fixture', '--model', 'claude-haiku-5-5'], { from: 'user' })
		).rejects.toThrow(/subscription/);
		expect(runFactory).toHaveBeenCalledTimes(1);
	}
);

test('the installed CLI resolves bundled factory definitions and steps outside the caller project', async () => {
	const { builtinFactoryRoot } =
		await import('../../../src/commands/development-tooling/factory-command/factoryRunLoad');
	const { readFileSync, existsSync } = await import('node:fs');
	const { join } = await import('node:path');
	const { pathToFileURL } = await import('node:url');
	const root = process.cwd();
	expect(builtinFactoryRoot(pathToFileURL(join(root, 'dist', 'index.js')).href)).toBe(root);
	expect(builtinFactoryRoot()).toBe(root);
	const files = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).files;
	for (const factory of [
		'DesignFactory',
		'TestFactory',
		'UIDesignFactory',
		'UIPlanFactory',
		'UIBuildFactory',
		'FactoryPlanFactory',
		'FactoryBuildFactory'
	]) {
		const spec = 'designs/factories/' + factory + '/factory.json';
		expect(files).toContain(spec);
		if (factory === 'FactoryPlanFactory' || factory === 'FactoryBuildFactory') continue;
		const dir = 'output/built-factories/' + factory + '/steps';
		expect(files).toContain(dir);
		for (const step of JSON.parse(readFileSync(join(root, spec), 'utf8')).steps) {
			for (const file of [step.id + '.ts', 'samples.json', 'judge-rows.json'])
				expect(existsSync(join(root, dir, step.id, file))).toBe(true);
		}
	}
});
