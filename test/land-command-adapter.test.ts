import { chmod, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { LandCommand } from '../src/commands/projects-sessions/LandCommand';
import {
	BaseMovedError,
	createLandGitAdapter,
	isBaseMovedMergeError
} from '../src/workflows/projects-sessions/land-pull-request/landGitAdapter';
import { checkGit } from '../scripts/shared-checks/checkGit';
import { withTempDir } from './support/temporary';

const run = vi.hoisted(() => vi.fn());
vi.mock('../src/commands/development-tooling/factory-command/LandFactory/landFactoryRun', () => ({
	runLandFactory: run
}));

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	run.mockReset();
});

test('land passes the request to LandFactory and exits 0 only when merged', async () => {
	const log = vi.spyOn(console, 'log').mockImplementation(() => {});
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	const command = new LandCommand();

	run.mockResolvedValue({ status: 'merged', note: 'Merged.' });
	const flags = { mode: 'direct', batch: 'batch', reason: 'why', target: ['A'], share: 'local' };
	await expect(command.run('7', flags)).resolves.toBe(0);
	expect(run.mock.calls[0][0]).toMatchObject({
		pr: '7',
		mode: 'direct',
		batchBranch: 'batch',
		skipReason: 'why',
		targets: ['A'],
		share: 'local'
	});
	expect(log).toHaveBeenCalledWith('Merged.');

	run.mockResolvedValue({ status: 'blocked', note: 'Blocked.' });
	await expect(command.run(undefined)).resolves.toBe(1);
	expect(run.mock.calls[1][0]).toMatchObject({ mode: 'land', share: undefined });
	expect(error).toHaveBeenCalledWith('Blocked.');
	await expect(command.run('7', { json: true })).resolves.toBe(1);
	expect(log).toHaveBeenCalledWith(JSON.stringify({ status: 'blocked', note: 'Blocked.' }));
});

test('land refuses an unknown mode or share before anything runs', async () => {
	await expect(new LandCommand().run('7', { mode: 'other' })).rejects.toThrow('Expected --mode');
	await expect(new LandCommand().run('7', { share: 'some' })).rejects.toThrow('Expected --share');
	expect(run).not.toHaveBeenCalled();
});

test('a merge refused because the base moved is told apart from other failures', () =>
	withTempDir('land-gh-', async (dir) => {
		const gh = join(dir, 'gh');
		const answer = async (stderr: string) => {
			await writeFile(gh, `#!/bin/sh\necho "${stderr}" >&2\nexit 1\n`);
			await chmod(gh, 0o755);
		};
		vi.stubEnv('PATH', dir + delimiter + process.env.PATH);
		const adapter = createLandGitAdapter(dir);
		const merge = () => adapter.mergePull('owner/repo', 7, 'a'.repeat(40));

		await answer('Base branch was modified');
		await expect(merge()).rejects.toBeInstanceOf(BaseMovedError);
		await answer('permission denied');
		await expect(merge()).rejects.toThrow('permission denied');
		await expect(merge()).rejects.not.toBeInstanceOf(BaseMovedError);
		expect(isBaseMovedMergeError('Head branch is out of date')).toBe(true);
		expect(isBaseMovedMergeError('permission denied')).toBe(false);
	}));

test('fetch and push remotes must name one repository', () =>
	withTempDir('land-remote-', async (dir) => {
		checkGit(dir, ['init', '-q']);
		checkGit(dir, ['remote', 'add', 'origin', 'https://github.com/owner/repo.git']);
		await expect(createLandGitAdapter(dir).resolveRepo()).resolves.toBe('owner/repo');
		checkGit(dir, ['remote', 'set-url', '--push', 'origin', 'https://github.com/other/repo.git']);
		await expect(createLandGitAdapter(dir).resolveRepo()).rejects.toThrow('same repository');
	}));
