#!/usr/bin/env bun
// @harness-uid u_c2odaqhucl
import { checkCommit, checkGit, checkMain, checkRepository } from './shared-checks/checkGit';
import { ExpectedCliError } from '../src/core/errors';

/** Retry an exact check from its saved feature checkout, keeping the prior commit reachable. */
export async function retryNativeReleaseCheck(
	cwd: string,
	{ item, candidate, base }: { item: string; candidate: string; base: string },
	submit: (item: string, commit: string) => Promise<number>
): Promise<number> {
	if (
		!/^[a-z0-9]{6,12}$/.test(item) ||
		![candidate, base].every((sha) => /^[a-f0-9]{40}$/.test(sha))
	)
		throw new ExpectedCliError('Expected a Tracker item, saved commit and observed main commit.');
	const repo = checkRepository(cwd);
	const receipt = `refs/harness/native-release-retries/${item}/${base}`;
	if (checkGit(repo, ['for-each-ref', '--format=%(refname)', receipt]) === receipt)
		throw new ExpectedCliError(
			'This native rollout already reserved its retry against that main commit.'
		);
	const branch = checkGit(cwd, ['symbolic-ref', '--short', 'HEAD']);
	if (
		['main', 'master', 'dev', 'staging', 'preprod', 'production'].includes(branch) ||
		checkGit(cwd, ['status', '--porcelain']) ||
		checkCommit(cwd, 'HEAD') !== candidate
	)
		throw new ExpectedCliError('Retry from the clean feature branch at the exact saved commit.');
	if (checkMain(repo) !== base)
		throw new ExpectedCliError('Main moved again. Reconcile the release against the new base.');
	if (checkGit(cwd, ['merge-base', base, candidate]) === base)
		throw new ExpectedCliError('The saved commit already contains that main commit.');
	// Creation with an empty expected value fences two worktrees using the same Git repository.
	checkGit(repo, ['update-ref', receipt, candidate, '']);
	try {
		checkGit(cwd, ['rebase', base]);
	} catch (error) {
		checkGit(cwd, ['rebase', '--abort']);
		throw error;
	}
	const head = checkCommit(cwd, 'HEAD');
	checkGit(cwd, ['merge-base', '--is-ancestor', base, head]);
	return await submit(item, head);
}

if (import.meta.main) {
	const [item = '', candidate = '', base = '', ...extra] = process.argv.slice(2);
	try {
		if (extra.length)
			throw new ExpectedCliError('Expected only the item, saved commit and main commit.');
		process.exitCode = await retryNativeReleaseCheck(
			process.cwd(),
			{ item, candidate, base },
			(id, head) =>
				Bun.spawn(
					['bun', 'run', 'check', '--item', id, '--commit', head, '--release', '--exact', '--json'],
					{
						stdin: 'ignore',
						stdout: 'inherit',
						stderr: 'inherit'
					}
				).exited
		);
	} catch (error) {
		console.error(
			error instanceof Error ? error.message : 'Native release check could not be retried.'
		);
		process.exitCode = 1;
	}
}
