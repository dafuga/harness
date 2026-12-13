// @harness-uid u_sbz3zzk4fx
import { ExpectedCliError } from '../../src/core/errors';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import type { CandidateTree, CheckRequest } from './sharedCheck.types';

export class CandidateConflict extends Error {}

export function checkGit(repo: string, args: string[], input?: string): string {
	const checkout = args[0] === 'worktree' && args[1] === 'add';
	const git = process.platform === 'darwin' ? '/usr/bin/git' : 'git';
	const child = spawnSync(git, ['-C', repo, ...args], {
		encoding: 'utf8',
		input,
		timeout: checkout ? 300_000 : 30_000,
		maxBuffer: 8 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
	});
	if (!child.error && child.status === 0) return child.stdout.trimEnd();
	const status = `exited ${child.status ?? child.signal}`;
	if (!checkout) throw child.error ?? new ExpectedCliError(`git ${args[0]} ${status}`);
	const code = errorCode(child.error);
	const detail = `git worktree add ${code ?? status}${checkoutDetail(child.stderr)}`;
	throw Object.assign(new ExpectedCliError(detail), { code });
}

function errorCode(error: unknown) {
	return (error as { code?: string } | undefined)?.code;
}

export function emptyCheckCommit(repo: string, message: string, write: boolean): string {
	const update = write ? ['-w'] : [];
	const tree = checkGit(repo, ['hash-object', '-t', 'tree', '--stdin', ...update], '');
	const identity = 'Harness Check Queue <harness-check@localhost> 0 +0000';
	const data = `tree ${tree}\nauthor ${identity}\ncommitter ${identity}\n\n${message}`;
	return checkGit(repo, ['hash-object', '-t', 'commit', '--stdin', ...update], data);
}

export function checkRepository(cwd: string): string {
	const args = ['rev-parse', '--path-format=absolute', '--git-common-dir'];
	return fs.realpathSync(checkGit(cwd, args));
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

// Hooks can print credentials. Only quote known diagnoses from the end of stderr.
function checkoutDetail(stderr: string | null): string {
	const reasons =
		/no space left on device|permission denied|disk quota exceeded|read-only file system|already registered|already exists|unable to create file|cannot lock ref|invalid reference|not a valid object name|input\/output error|file name too long|unable to checkout working tree/gi;
	const diagnosis = stderr?.slice(-2048).match(reasons)?.at(-1);
	return diagnosis ? `: ${diagnosis}` : '';
}

function ownership(repo: string, directory: string, pid: number, commit: string) {
	const stat = fs.lstatSync(directory, { bigint: true });
	if (!stat.isDirectory()) throw new ExpectedCliError('Invalid snapshot directory.');
	const id = `${stat.dev}:${stat.ino}`;
	return JSON.stringify({ pid, host: hostname(), repo, commit, directory, id });
}

function reclaim(repo: string, home: string) {
	for (const entry of fs.readdirSync(home, { withFileTypes: true })) {
		if (!entry.isDirectory() || !/^snapshot-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
		const temporary = join(home, entry.name);
		const directory = join(temporary, 'checkout');
		try {
			const marker = join(temporary, 'owner.json');
			if (!fs.lstatSync(marker).isFile()) continue;
			const record = fs.readFileSync(marker, 'utf8');
			const { pid, commit } = JSON.parse(record);
			if (typeof commit !== 'string') continue;
			if (record !== ownership(repo, directory, pid, commit) || !workerGone(pid)) continue;
			const list = checkGit(repo, ['worktree', 'list', '--porcelain', '-z']);
			const expected = `worktree ${directory}\0HEAD ${commit}\0detached`;
			if (list.split('\0\0').includes(expected)) removeSnapshot(repo, temporary, false);
		} catch {
			// Unknown ownership or unavailable Git: leave this snapshot alone.
		}
	}
}

function workerGone(pid: number) {
	if (!Number.isSafeInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return false;
	} catch (error) {
		return errorCode(error) === 'ESRCH';
	}
}

function removeSnapshot(repo: string, temporary: string, partial: boolean) {
	const directory = join(temporary, 'checkout');
	try {
		checkGit(repo, ['worktree', 'remove', '--force', directory]);
	} catch (error) {
		// Never prune other registrations or recursively delete a stale checkout.
		if (!partial) throw error;
		const listed = checkGit(repo, ['worktree', 'list', '--porcelain', '-z']);
		if (listed.split('\0').includes(`worktree ${directory}`)) throw error;
		fs.rmSync(directory, { recursive: true, force: true });
	}
	fs.rmSync(join(temporary, 'owner.json'), { force: true });
	fs.rmdirSync(temporary);
}

export async function inCheckWorktree<T>(
	candidate: CandidateTree,
	home: string,
	run: (directory: string) => Promise<T>
): Promise<T> {
	const { repo, commit } = candidate;
	const root = fs.realpathSync(home);
	reclaim(repo, root);
	for (let attempt = 0; ; attempt++) {
		const temporary = fs.mkdtempSync(join(root, 'snapshot-'));
		const directory = join(temporary, 'checkout');
		let added = false;
		let result: T;
		try {
			checkGit(repo, ['worktree', 'add', '--detach', '--quiet', directory, commit]);
			added = true;
			const marker = ownership(repo, directory, process.pid, commit);
			fs.writeFileSync(join(temporary, 'owner.json'), marker, { flag: 'wx' });
			result = await run(directory);
		} catch (error) {
			try {
				removeSnapshot(repo, temporary, !added);
			} catch {
				// Preserve the checkout or check error.
			}
			if (added || attempt || errorCode(error) !== 'ETIMEDOUT') throw error;
			continue;
		}
		removeSnapshot(repo, temporary, false);
		return result;
	}
}
