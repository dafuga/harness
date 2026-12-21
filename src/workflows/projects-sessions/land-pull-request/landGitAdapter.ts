import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/development-tooling/errors';
import { describeCommandFailure } from '../../../commands/projects-sessions/tracker-command/trackerLandingFailure';
import { repositoryName } from '../../../commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';
import {
	buildDiffSummary,
	checkAncestor,
	createCleanWorktree,
	pushRebasedHead,
	rebaseIfNeeded,
	removeCleanWorktree,
	resolveDefaultActor
} from './landGitWorktree';
import type { GitExec, LandGitAdapter, PullRequestInfo } from './landPullRequest.types';

const exec = promisify(execFile);
const shaSchema = z.string().regex(/^[a-f0-9]{40}$/);
const pullSchema = z.object({
	number: z.number().int().positive(),
	title: z.string(),
	state: z.enum(['OPEN', 'MERGED', 'CLOSED']),
	isDraft: z.boolean(),
	baseRefName: z.string().min(1),
	headRefName: z.string().min(1),
	headRefOid: shaSchema,
	isCrossRepository: z.boolean(),
	mergeCommit: z.object({ oid: shaSchema }).nullable(),
	url: z.string().optional()
});

const pullFields = Object.keys(pullSchema.shape).join(',');

export class BaseMovedError extends ExpectedCliError {
	constructor(detail: string) {
		super(detail);
	}
}

export function createLandGitAdapter(cwd: string, signal?: AbortSignal): LandGitAdapter {
	const run = (bin: string, args: string[], dir = cwd, timeout = 120_000) =>
		runProcess(bin, args, { cwd: dir, signal, timeout });
	const git: GitExec = (args, dir = cwd) => run('git', args, dir);
	return {
		resolveRepo: () => resolveOriginRepo(git),
		readPull: (repo, pr) => readPullInfo(run, repo, pr),
		fetchRefs: (baseBranch, headRefName, pr) => fetchPullRefs(git, baseBranch, headRefName, pr),
		remoteBranchSha: (branch) => readRemoteBranchSha(git, branch),
		createWorktree: (commit) => createCleanWorktree(git, cwd, commit),
		removeWorktree: (worktree) => removeCleanWorktree(git, worktree),
		isAncestor: (ancestor, descendant, dir) => checkAncestor(git, ancestor, descendant, dir),
		rebase: (worktree, base) => rebaseIfNeeded(git, worktree, base),
		treeSha: async (worktree, commit) =>
			shaSchema.parse(await git(['rev-parse', `${commit}^{tree}`], worktree)),
		pushBranch: (worktree, headRefName, expectedOid) =>
			pushRebasedHead(git, worktree, headRefName, expectedOid),
		mergePull: (repo, pr, head) => squashMergePull(run, repo, pr, head),
		diffSummary: (worktree, base, head) => buildDiffSummary(git, worktree, base, head),
		gitCommonDir: async () => resolve(cwd, await git(['rev-parse', '--git-common-dir'])),
		defaultActor: () => resolveDefaultActor(git)
	};
}

async function runProcess(
	bin: string,
	args: string[],
	opts: { cwd: string; signal?: AbortSignal; timeout: number }
): Promise<string> {
	try {
		const { stdout } = await exec(bin, args, {
			cwd: opts.cwd,
			signal: opts.signal,
			timeout: opts.timeout,
			maxBuffer: 8 * 1024 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
		});
		return stdout.trim();
	} catch (error) {
		throw new ExpectedCliError(
			`Land command failed: ${bin} ${args[0] ?? ''}${describeCommandFailure(error)}`
		);
	}
}

async function resolveOriginRepo(git: GitExec): Promise<string> {
	const fetchUrl = repositoryName(await git(['remote', 'get-url', 'origin']));
	const pushUrl = repositoryName(await git(['remote', 'get-url', '--push', '--all', 'origin']));
	if (fetchUrl !== pushUrl)
		throw new ExpectedCliError('Fetch and push remotes must address the same repository.');
	return fetchUrl;
}

async function readPullInfo(
	run: (bin: string, args: string[]) => Promise<string>,
	repo: string,
	pr: number
): Promise<PullRequestInfo> {
	const raw = await run('gh', ['pr', 'view', String(pr), '--repo', repo, '--json', pullFields]);
	return pullSchema.parse(JSON.parse(raw));
}

async function fetchPullRefs(
	git: GitExec,
	baseBranch: string,
	headRefName: string,
	pr: number
): Promise<void> {
	await git([
		'fetch',
		'--no-tags',
		'origin',
		`refs/heads/${baseBranch}:refs/remotes/origin/${baseBranch}`
	]);
	try {
		await git([
			'fetch',
			'--no-tags',
			'origin',
			`refs/heads/${headRefName}:refs/remotes/origin/${headRefName}`
		]);
	} catch {
		await git(['fetch', '--no-tags', 'origin', `refs/pull/${pr}/head`]);
	}
}

async function readRemoteBranchSha(git: GitExec, branch: string): Promise<string> {
	const out = await git(['ls-remote', '--exit-code', 'origin', `refs/heads/${branch}`]);
	return shaSchema.parse(out.split(/\s+/)[0]);
}

async function squashMergePull(
	run: (bin: string, args: string[]) => Promise<string>,
	repo: string,
	pr: number,
	head: string
): Promise<void> {
	try {
		await run('gh', [
			'pr',
			'merge',
			String(pr),
			'--repo',
			repo,
			'--squash',
			'--match-head-commit',
			head
		]);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		if (isBaseMovedMergeError(message)) throw new BaseMovedError(message);
		throw error;
	}
}

export function isBaseMovedMergeError(message: string): boolean {
	return /base branch was modified|head branch was modified|not up to date|out of date|match-head-commit|expected head|required status|mergeable state/i.test(
		message
	);
}
