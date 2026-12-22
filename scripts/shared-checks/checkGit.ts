// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';

export function checkGit(repo: string, args: string[], input?: string): string {
	const child = spawnSync(
		process.platform === 'darwin' ? '/usr/bin/git' : 'git',
		['-C', repo, ...args],
		{
			encoding: 'utf8',
			input,
			timeout: 60_000,
			maxBuffer: 8 * 1024 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
		}
	);
	if (child.error) throw child.error;
	if (child.status !== 0)
		throw new ExpectedCliError(`git ${args[0]} exited ${child.status ?? child.signal}`);
	return child.stdout.trimEnd();
}

export function checkRepository(cwd: string): string {
	return realpathSync(checkGit(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']));
}

export function checkCommit(repo: string, ref: string): string {
	return checkGit(repo, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
}
