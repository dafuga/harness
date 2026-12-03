// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { existsSync, realpathSync, mkdtempSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import type { CandidateTree, CheckRequest } from './sharedCheck.types';

export class CandidateConflict extends Error {}

export function checkGit(repo: string, args: string[], input?: string): string {
	const verb = args[0]!;
	const program = checkGitProgram(verb);
	const first = runCheckGit(program, repo, args, input);
	const helper = githubPushHelper(repo, args, first);
	const child = helper ? runCheckGit(program, repo, [...helper, ...args], input) : first;
	if (child.error || child.status !== 0) throw new ExpectedCliError(gitFailure(verb, child));
	return child.stdout.trimEnd();
}

function runCheckGit(program: string, repo: string, args: string[], input?: string) {
	return spawnSync(program, ['-C', repo, ...args], {
		encoding: 'utf8',
		input,
		timeout: 30_000,
		maxBuffer: 8 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
	});
}

function checkGitProgram(verb: string): string {
	if (process.platform !== 'darwin') return 'git';
	// The Xcode credential helper can hang outside an unlocked login session.
	if (['fetch', 'ls-remote', 'push'].includes(verb)) {
		const brew = join(macGitBin(), 'git');
		if (existsSync(brew)) return brew;
	}
	return '/usr/bin/git';
}

function macGitBin(): string {
	return process.arch === 'arm64' ? '/opt/homebrew/bin' : '/usr/local/bin';
}

const httpsAuthenticationFailure = /authentication failed|terminal prompts disabled/i;

/** Reuse the existing GitHub CLI login only for the queue's canonical HTTPS write remote. */
function githubPushHelper(repo: string, args: string[], result: SpawnSyncReturns<string>) {
	if (process.platform !== 'darwin' || args[0] !== 'push' || result.error || result.status === 0)
		return;
	if (!httpsAuthenticationFailure.test(result.stderr)) return;
	if (args.slice(1).find((arg) => !arg.startsWith('-')) !== 'origin') return;
	const gh = join(macGitBin(), 'gh');
	if (!existsSync(gh)) return;
	const remote = checkGit(repo, ['remote', 'get-url', '--push', '--all', 'origin']);
	if (!/^https:\/\/github\.com\/dafuga\/harness(?:\.git)?$/i.test(remote)) return;
	const config = 'credential.https://github.com.helper';
	return ['-c', `${config}=`, '-c', `${config}=!${gh} auth git-credential`];
}

function gitFailure(verb: string, result: SpawnSyncReturns<string>): string {
	const prefix = `git ${verb}`;
	if ((result.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT')
		return `${prefix} timed out after 30 seconds. For remote operations, check connectivity and the headless Git credential helper.`;
	if (result.error) return `${prefix} could not complete.`;
	// Remote output can contain credentials or URLs. Report only recognized categories.
	const output = `${result.stdout}\n${result.stderr}`;
	if (httpsAuthenticationFailure.test(output) || /permission denied \(publickey\)/i.test(output))
		return `${prefix} could not authenticate. Check the headless Git credential helper.`;
	if (verb === 'push' && /\[remote rejected\]/i.test(output))
		return `${prefix} was rejected by the remote.`;
	return `${prefix} exited ${result.status ?? result.signal}${stderrDetail(result.stderr)}`;
}

/** The last stderr line with URLs and GitHub tokens redacted, so operators can see the cause. */
function stderrDetail(stderr: string | undefined): string {
	const line = stderr?.trim().split('\n').filter(Boolean).at(-1);
	if (!line) return '.';
	const safe = line
		.replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>')
		.replace(/\b(?:gh[pousr]_|github_pat_)\w+/g, '<token>');
	return `: ${safe.slice(0, 200)}`;
}

export function emptyCheckCommit(repo: string, message: string, write: boolean): string {
	const update = write ? ['-w'] : [];
	const tree = checkGit(repo, ['hash-object', '-t', 'tree', '--stdin', ...update], '');
	const identity = 'Harness Check Queue <harness-check@localhost> 0 +0000';
	const data = `tree ${tree}\nauthor ${identity}\ncommitter ${identity}\n\n${message}`;
	return checkGit(repo, ['hash-object', '-t', 'commit', '--stdin', ...update], data);
}

export function checkRepository(cwd: string): string {
	return realpathSync(checkGit(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']));
}

export function checkCommit(repo: string, ref: string): string {
	return checkGit(repo, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]);
}

export function checkMain(repo: string): string {
	// Refresh the integration base once per batch. If origin is configured, fail closed on fetch failure.
	if (checkGit(repo, ['remote']).split('\n').includes('origin')) {
		checkGit(repo, [
			'fetch',
			'--no-tags',
			'--no-auto-gc',
			'--no-write-fetch-head',
			'origin',
			'+HEAD:refs/harness/check-base'
		]);
		return checkCommit(repo, 'refs/harness/check-base');
	}
	return defaultLocalBase(repo);
}

function defaultLocalBase(repo: string): string {
	for (const ref of ['refs/heads/main', 'refs/heads/dev', 'HEAD']) {
		try {
			return checkCommit(repo, ref);
		} catch {
			/* Try the next local integration base candidate. */
		}
	}
	return checkCommit(repo, 'refs/heads/main');
}

export function pinCandidate(request: CheckRequest): void {
	checkGit(request.repo, ['update-ref', candidateRef(request.id), request.commit]);
}

export function unpinCandidate(request: CheckRequest): void {
	checkGit(request.repo, ['update-ref', '-d', candidateRef(request.id), request.commit]);
}

function candidateRef(id: string): string {
	return `refs/harness/queued-checks/${id}`;
}

export function combineCandidates(base: string, requests: CheckRequest[]): CandidateTree {
	const repo = requests[0]!.repo;
	let commit = base;
	for (const tip of new Set(requests.map((request) => request.commit))) {
		if (commit === tip) continue;
		const ancestor = checkGit(repo, ['merge-base', commit, tip]);
		if (ancestor === tip) continue;
		commit = ancestor === commit ? tip : mergeCandidate(repo, commit, tip);
	}
	return { repo, base, commit, tree: checkGit(repo, ['rev-parse', `${commit}^{tree}`]) };
}

function mergeCandidate(repo: string, head: string, tip: string): string {
	let tree: string;
	try {
		tree = checkGit(repo, ['merge-tree', '--write-tree', head, tip]).split('\n')[0]!;
	} catch (error) {
		throw new CandidateConflict(`Could not combine ${tip.slice(0, 12)} with queued changes.`, {
			cause: error
		});
	}
	return checkGit(repo, [
		'-c',
		'user.name=Harness Check Queue',
		'-c',
		'user.email=harness-check@localhost',
		'commit-tree',
		tree,
		'-p',
		head,
		'-p',
		tip,
		'-m',
		'Harness check queue candidate'
	]);
}

export async function inCheckWorktree<T>(
	candidate: CandidateTree,
	home: string,
	run: (directory: string) => Promise<T>
): Promise<T> {
	const temporary = mkdtempSync(join(home, 'snapshot-'));
	const directory = join(temporary, 'checkout');
	let added = false;
	try {
		checkGit(candidate.repo, [
			'worktree',
			'add',
			'--detach',
			'--quiet',
			directory,
			candidate.commit
		]);
		added = true;
		return await run(directory);
	} finally {
		if (added) checkGit(candidate.repo, ['worktree', 'remove', '--force', directory]);
		rmdirSync(temporary);
	}
}
