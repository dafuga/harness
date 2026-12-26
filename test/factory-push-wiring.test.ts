import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BuildCommand } from '../src/commands/development-tooling/BuildCommand';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import * as runner from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { withTempRepo } from './support/temporary';

beforeEach(() => {
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
	vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
});
afterEach(() => {
	vi.unstubAllEnvs();
});

test('the run adapter pushes only what each action allows', () =>
	withTempRepo(async ({ root, git }) => {
		const bare = join(root, 'remote.git');
		git('init', '--bare', '-q', bare);
		git('remote', 'add', 'origin', bare);
		git('commit', '--allow-empty', '-qm', 'fixture');
		git('switch', '-qc', 'work');
		git('branch', '-f', 'main');
		git('branch', 'feature/x');
		const outside = hostOutsideAdapter(root, join(root, 'out'));
		await expect(outside('git', 'push-branch', { branch: 'feature/x' })).rejects.toThrow();
		await expect(outside('git', 'push-branch', { branch: 'main' })).rejects.toThrow();
		await expect(outside('git', 'push', { ref: 'main' })).rejects.toThrow();
		expect(git('--git-dir', bare, 'for-each-ref')).toBe('');
	}));

test.each([[['--no-publish']], [['--input', 'publish=false']]])(
	'harness build %j keeps UIBuildFactory local',
	(flags) =>
		withTempRepo(async ({ root }) => {
			const program = new Command();
			new BuildCommand().register(program);
			const stop = new Error('stop before model execution');
			const run = vi.spyOn(runner, 'runFactory').mockRejectedValue(stop);
			const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
			try {
				const args = ['build', 'component', 'Tile', '--item', 'fixture', ...flags];
				await expect(program.parseAsync(args, { from: 'user' })).rejects.toBe(stop);
				expect(run.mock.calls[0]![0]).toBe('UIBuildFactory');
				expect(run.mock.calls[0]![1].inputs).toMatchObject({ 'no-publish': true });
			} finally {
				cwd.mockRestore();
				run.mockRestore();
			}
		})
);
