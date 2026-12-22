import { withTempRepo } from '../../support/temporary';
import { Command } from 'commander';
import { afterEach, expect, test, vi } from 'vitest';
import { BuildCommand } from '../../../src/commands/development-tooling/BuildCommand';
import { DesignCommand } from '../../../src/commands/planning-collaboration/DesignCommand';
import { runFactory } from '../../../src/commands/development-tooling/factory-command/factoryRunRunner';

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
			const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			await cli().parseAsync([verb, kind, 'Demo', '--mock', '--json', '--budget-usd', '1'], {
				from: 'user'
			});
			// A build also reports its timing, so only the outcome is pinned here.
			expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ status: 'passed' });
			expect(runFactory).toHaveBeenCalledExactlyOnceWith(
				factory,
				expect.objectContaining({
					mock: true,
					budgetUsd: 1,
					inputs: expect.objectContaining({ name: 'Demo', kind: kind === 'ui' ? 'page' : kind })
				})
			);
			if (kind === 'ui') expect(warn).not.toHaveBeenCalled();
			else {
				expect(warn).toHaveBeenCalledTimes(1);
				expect(warn.mock.calls[0]?.[0]).toContain(`harness ${verb} ui <name>`);
			}
		}
	);
}

test('ui accepts --kind component and prints no legacy alias hint', async () => {
	vi.spyOn(console, 'log').mockImplementation(() => {});
	const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
	await cli().parseAsync(['build', 'ui', 'Picker', '--kind', 'component', '--mock'], {
		from: 'user'
	});
	expect(runFactory).toHaveBeenCalledExactlyOnceWith(
		'UIBuildFactory',
		expect.objectContaining({
			mock: true,
			inputs: expect.objectContaining({ name: 'Picker', kind: 'component' })
		})
	);
	expect(warn).not.toHaveBeenCalled();
});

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
			expect.objectContaining({
				mock: false,
				model: 'gpt-6-luna:medium',
				uiProjectRoot: process.cwd()
			})
		);
		await cli().parseAsync([verb, 'ui', 'Fixture', '--model', 'claude-haiku-5-5'], {
			from: 'user'
		});
		expect(runFactory).toHaveBeenLastCalledWith(
			expect.any(String),
			expect.objectContaining({ mock: false, model: 'claude-haiku-5-5:medium' })
		);
		await expect(
			cli().parseAsync([verb, 'ui', 'Fixture', '--model', 'anthropic:claude-haiku-5-5'], {
				from: 'user'
			})
		).rejects.toThrow(/Claude Code/);
		expect(runFactory).toHaveBeenCalledTimes(2);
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
			// A call to another factory ships no samples of its own: the called factory has them.
			const own = step.kind === 'call-factory' ? [] : ['samples.json', 'judge-rows.json'];
			for (const file of [step.id + '.ts', ...own])
				expect(existsSync(join(root, dir, step.id, file))).toBe(true);
		}
	}
});

test.each(['design', 'plan', 'build', 'build test'])('%s rejects unknown kinds', async (verb) => {
	await expect(
		cli().parseAsync([...verb.split(' '), 'unknown', 'Demo', '--mock'], { from: 'user' })
	).rejects.toThrow(/unknown command/);
	expect(runFactory).not.toHaveBeenCalled();
});

test('only a fresh component request can start without a committed receipt', async () => {
	vi.stubEnv('HARNESS_BUILD_MOCK', '0');
	vi.spyOn(console, 'log').mockImplementation(() => {});
	await withTempRepo(async ({ root, git }) => {
		git('commit', '--allow-empty', '-qm', 'source');
		vi.spyOn(process, 'cwd').mockReturnValue(root);
		const item = 'UI-1042';
		async function read(...flags: string[]) {
			await cli().parseAsync(['build', 'component', 'ListRow', '--item', item, ...flags], {
				from: 'user'
			});
			const options = vi.mocked(runFactory).mock.calls.at(-1)![1];
			return options.outsideAdapter!('receipt', 'read', { item, branch: 'HEAD' });
		}
		const missing = { code: 'RECEIPT_NOT_FOUND' };
		await expect(read('--mode', 'resume')).rejects.toMatchObject(missing);
		await expect(read('--mode', 'continue')).rejects.toMatchObject(missing);
		await expect(read('--no-publish')).resolves.toEqual({ ok: true, status: 'fresh' });
		git('update-ref', 'refs/remotes/origin/build/' + item, 'HEAD');
		await expect(read()).rejects.toMatchObject(missing);
		git('update-ref', '-d', 'refs/remotes/origin/build/' + item);
		git('branch', 'build/' + item);
		await expect(read('--no-publish')).rejects.toMatchObject(missing);
	});
	// The real reference check takes about 4 s on a busy NUC.
}, 30_000);
