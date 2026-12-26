import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { withTrackerRunMark } from '../../../../adapters/projects-sessions/tracker-run-mark-adapter/trackerRunMark';
import { phase } from '../../../../utils/development-tooling/buildTiming';
import {
	BaseMovedError,
	createLandGitAdapter
} from '../../../../workflows/projects-sessions/land-pull-request/landGitAdapter';
import type { LandGitAdapter } from '../../../../workflows/projects-sessions/land-pull-request/landPullRequest.types';
import type { FactoryJsonRecord } from '../factoryBuild.types';

const exec = promisify(execFile);
const listed = 200;

function refused(message: string): Error {
	return Object.assign(new Error('E_BAD_ACTION_REQUEST: ' + message), {
		code: 'E_BAD_ACTION_REQUEST'
	});
}

async function command(root: string, bin: string, args: string[]) {
	const { stdout } = await exec(bin, args, {
		cwd: root,
		timeout: 120_000,
		maxBuffer: 16 * 1024 * 1024,
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
	});
	return stdout.trim();
}

const lines = (text: string) => text.split('\0').filter(Boolean);

function changedFiles(root: string, from: string, to: string) {
	return command(root, 'git', ['diff', '--no-renames', '--name-only', '-z', from, to]).then(lines);
}

async function stagedFiles(root: string) {
	const text = await command(root, 'git', ['diff', '--cached', '--name-only']);
	return text.split('\n').filter(Boolean);
}

async function pullFiles(root: string, repo: string, pr: number) {
	const path = `repos/${repo}/pulls/${pr}/files?per_page=100`;
	const text = await command(root, 'gh', ['api', '--paginate', path, '--jq', '.[].filename']);
	return text.split('\n').filter(Boolean);
}

/** Pull requests merged into the batch branch that main does not contain yet. */
async function batchPulls(root: string, repo: string, branch: string) {
	const git = createLandGitAdapter(root);
	await command(root, 'git', ['fetch', '--no-tags', 'origin', branch, 'main']);
	const base = await git.remoteBranchSha('main');
	const head = await git.remoteBranchSha(branch);
	const commits = new Set(
		(await command(root, 'git', ['rev-list', `${base}..${head}`])).split('\n')
	);
	const args = ['pr', 'list', '--repo', repo, '--base', branch, '--state', 'merged'];
	const fields = ['--limit', String(listed), '--json', 'number,title,mergeCommit'];
	const pulls = JSON.parse(await command(root, 'gh', [...args, ...fields])) as {
		number: number;
		title: string;
		mergeCommit: { oid: string } | null;
	}[];
	if (pulls.length === listed) throw Error('Too many merged pull requests to list');
	const waiting = pulls.filter((pull) => commits.has(pull.mergeCommit?.oid ?? ''));
	return Promise.all(
		waiting.map(async ({ number, title }) => ({
			number,
			title,
			state: 'MERGED',
			isDraft: false,
			isFork: false,
			baseBranch: branch,
			headBranch: branch,
			headCommit: head,
			files: await pullFiles(root, repo, number)
		}))
	);
}

/** `github:read`: the pull requests of a landing, or the current head right before merging. */
export async function landGithubRead(root: string, request: FactoryJsonRecord) {
	const git = createLandGitAdapter(root);
	const repo = await git.resolveRepo();
	const branch = String(request.batchBranch);
	const sweep = request.mode === 'sweep';
	if (request.query === 'head') {
		if (sweep) return { headCommit: await git.remoteBranchSha(branch), state: 'OPEN' };
		const pull = await git.readPull(repo, Number(request.pr));
		return { headCommit: pull.headRefOid, state: pull.state };
	}
	if (request.query !== 'change') throw refused('Expected query change or head');
	if (sweep) return { pulls: await batchPulls(root, repo, branch) };
	const pull = await git.readPull(repo, Number(request.pr));
	return {
		pulls: [
			{
				number: pull.number,
				title: pull.title,
				state: pull.state,
				isDraft: pull.isDraft,
				isFork: pull.isCrossRepository,
				baseBranch: pull.baseRefName,
				headBranch: pull.headRefName,
				headCommit: pull.headRefOid,
				files: await pullFiles(root, repo, pull.number)
			}
		]
	};
}

/** `git:read`: staged files, or with a query the checked commit or what a moved base touched. */
export async function landGitRead(root: string, request: FactoryJsonRecord) {
	if (!request.query) return { staged: await stagedFiles(root) };
	const git = createLandGitAdapter(root);
	const baseBranch = String(request.baseBranch);
	if (request.query === 'moved') {
		const from = String(request.baseCommit);
		const baseCommit = await git.remoteBranchSha(baseBranch);
		if (baseCommit === from) return { baseCommit, files: [], parts: [] };
		await command(root, 'git', ['fetch', '--no-tags', 'origin', baseBranch]);
		const files = await changedFiles(root, from, baseCommit);
		const { partsOfFiles } = await import('./landFactoryUnits');
		return { baseCommit, files, parts: partsOfFiles(String(request.worktree), files) };
	}
	if (request.query !== 'prepare') throw refused('Expected query prepare or moved');
	const headBranch = String(request.headBranch);
	await git.fetchRefs(baseBranch, headBranch, Number(request.pr ?? 0));
	const baseCommit = await git.remoteBranchSha(baseBranch);
	const sourceCommit = String(request.headCommit ?? (await git.remoteBranchSha(headBranch)));
	const worktree = await git.createWorktree(sourceCommit);
	try {
		// A sweep keeps its merge commits, so its branch must already contain main.
		const contained = await git.isAncestor(baseCommit, sourceCommit, worktree);
		if (request.pr == null && !contained)
			throw refused(`Merge ${baseBranch} into ${headBranch} before the sweep`);
		const { head, rebased } = await git.rebase(worktree, baseCommit);
		const files = await changedFiles(worktree, baseCommit, head);
		return { baseCommit, sourceCommit, headCommit: head, rebased, worktree, files };
	} catch (error) {
		await git.removeWorktree(worktree);
		throw error;
	}
}

async function mergeSweep(root: string, request: FactoryJsonRecord) {
	const { headCommit, baseCommit, baseBranch, worktree } = request as Record<string, string>;
	const tree = await command(worktree, 'git', ['rev-parse', headCommit + '^{tree}']);
	const message = `chore: sweep ${String(request.headBranch)} into ${baseBranch}`;
	const parents = ['-p', baseCommit, '-p', headCommit];
	const merge = await command(worktree, 'git', ['commit-tree', tree, ...parents, '-m', message]);
	// A plain push only fast-forwards, so it is refused when main moved after the last read.
	await command(root, 'git', ['push', '--no-thin', 'origin', `${merge}:refs/heads/${baseBranch}`]);
	return { status: 'merged', mergeCommit: merge };
}

/** GitHub can take a moment to name the merge commit. */
async function mergedCommit(git: LandGitAdapter, repo: string, pr: number) {
	for (let read = 0; read < 10; read++) {
		const { state, mergeCommit } = await git.readPull(repo, pr);
		if (state === 'MERGED' && mergeCommit) return mergeCommit.oid;
		await delay(500);
	}
	throw Error('GitHub did not confirm the merge');
}

/** Whether the pull request now targets another branch, or its branch has another commit. */
async function baseChanged(git: LandGitAdapter, repo: string, request: FactoryJsonRecord) {
	const [pull, commit] = await Promise.all([
		git.readPull(repo, Number(request.pr)),
		git.remoteBranchSha(String(request.baseBranch))
	]);
	return pull.baseRefName !== request.baseBranch || commit !== request.baseCommit;
}

/** `pull-request:merge`: merge exactly the checked commit, or report that something moved. */
export function landMerge(root: string, request: FactoryJsonRecord) {
	return withTrackerRunMark(() => mergeChecked(root, request));
}

async function mergeChecked(root: string, request: FactoryJsonRecord) {
	const git = createLandGitAdapter(root);
	try {
		if (request.method === 'merge') return await mergeSweep(root, request);
		if (request.method !== 'squash') throw refused('Expected method squash or merge');
		const repo = await git.resolveRepo();
		const pr = Number(request.pr);
		const head = String(request.headCommit);
		if (head !== request.sourceCommit) {
			const branch = String(request.headBranch);
			await git.pushBranch(String(request.worktree), branch, String(request.sourceCommit));
		}
		// GitHub only checks the head of a squash, so the base is compared here, right before it.
		if (await baseChanged(git, repo, request)) return { status: 'moved', mergeCommit: null };
		await phase('merge', () => git.mergePull(repo, pr, head));
		return { status: 'merged', mergeCommit: await mergedCommit(git, repo, pr) };
	} catch (error) {
		const text = error instanceof Error ? error.message : '';
		if (error instanceof BaseMovedError || /non-fast-forward|fetch first|stale info/.test(text))
			return { status: 'moved', mergeCommit: null };
		throw error;
	}
}
