// @harness-uid u_pxxv6wmbyf
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { recreatableIgnoredPath } from '../../../utils/projects-sessions/trackerWorktreeRetention';
import { readTrackerWorktreeGit } from './trackerWorktreeGit';
import { trackerWorktreePublished } from './trackerWorktreePublication';
import type { TrackerRemoteCache } from './trackerWorktreeReclaim.types';

/** The configured repository that registered this checkout, judged without running git inside it. */
export async function trackerWorktreeOwner(
	worktree: string,
	repositories: readonly string[],
	signal: AbortSignal
): Promise<string | undefined> {
	const marker = join(worktree, '.git');
	if (!lstatSync(worktree).isDirectory() || !lstatSync(marker).isFile()) return undefined;
	const gitDirectory = /^gitdir: (.+)\n?$/.exec(readFileSync(marker, 'utf8'))?.[1];
	if (!gitDirectory) return undefined;
	const registry = dirname(realpathSync(resolve(worktree, gitDirectory)));
	for (const repo of repositories) {
		const common = await readTrackerWorktreeGit(
			repo,
			['rev-parse', '--git-common-dir'],
			signal
		).catch(() => undefined);
		if (common && registry === join(realpathSync(resolve(repo, common.trim())), 'worktrees'))
			return repo;
	}
	return undefined;
}

/** A submodule nobody initialized is an empty or missing directory and holds nothing. */
function checkedOutSubmodule(worktree: string, index: string) {
	return index.split('\0').some((entry) => {
		if (!entry.startsWith('160000 ')) return false;
		const path = join(worktree, entry.slice(entry.indexOf('\t') + 1));
		return existsSync(path) && readdirSync(path).length > 0;
	});
}

/** Why the checkout's contents keep it, or null when removing it loses no work. */
export async function inspectTrackerWorktree(
	worktree: string,
	source: { repo: string; remotes: TrackerRemoteCache },
	signal: AbortSignal
): Promise<string | null> {
	const read = (args: string[]) => readTrackerWorktreeGit(worktree, args, signal);
	// Checked before status, which would otherwise run git inside each submodule.
	if (checkedOutSubmodule(worktree, await read(['ls-files', '--stage', '-z'])))
		return 'has checked-out submodules';
	// Assume-unchanged (lowercase) and skip-worktree (S) files hide edits from status.
	if (/^(?:[a-z]|S) /m.test(await read(['ls-files', '-v']))) return 'has hidden index flags';
	const status = await read([
		'status',
		'--porcelain=v1',
		'-z',
		'--untracked-files=all',
		'--ignored=matching'
	]);
	for (const entry of status.split('\0').filter(Boolean)) {
		if (!entry.startsWith('!! ')) return 'has uncommitted changes';
		if (!recreatableIgnoredPath(entry.slice(3))) return 'has ignored files that may be work';
	}
	return (await trackerWorktreePublished(worktree, source, signal)) ? null : 'has unpushed commits';
}
