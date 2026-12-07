// @harness-uid u_jraclidi7a
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type {
	GateCheckResult,
	PullRequestInfo,
	RebaseResult,
	RulesCheckInput
} from './mergeParts.types';

export function execCmd(bin: string, args: string[], cwd: string) {
	const result = spawnSync(bin, args, {
		cwd,
		encoding: 'utf8',
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
	});
	return {
		ok: result.status === 0,
		status: result.status ?? 1,
		stdout: (result.stdout ?? '').trim(),
		stderr: (result.stderr ?? '').trim()
	};
}

export async function withDetachedWorktree<T>(
	root: string,
	ref: string,
	fn: (worktree: string) => Promise<T> | T
): Promise<T> {
	const worktree = mkdtempSync(join(tmpdir(), 'harness-merge-part-'));
	const added = execCmd('git', ['worktree', 'add', '--detach', worktree, ref], root);
	if (!added.ok) {
		rmSync(worktree, { recursive: true, force: true });
		throw new ExpectedCliError(`git worktree add failed: ${added.stderr}`);
	}
	const rootModules = join(root, 'node_modules');
	if (existsSync(rootModules) && !existsSync(join(worktree, 'node_modules'))) {
		symlinkSync(rootModules, join(worktree, 'node_modules'), 'dir');
	}
	try {
		return await fn(worktree);
	} finally {
		execCmd('git', ['worktree', 'remove', '--force', worktree], root);
		rmSync(worktree, { recursive: true, force: true });
	}
}

export async function hasRegressionLoopNotesLive(
	root: string,
	pr: PullRequestInfo,
	target: string
): Promise<boolean> {
	execCmd('git', ['fetch', 'origin', target, pr.headRefName], root);
	execCmd('git', ['fetch', 'origin', '+refs/notes/harness:refs/notes/harness-origin'], root);
	const revList = execCmd('git', ['rev-list', `origin/${target}..origin/${pr.headRefName}`], root);
	if (!revList.ok || !revList.stdout) return false;
	for (const sha of revList.stdout.split('\n').filter(Boolean)) {
		const note = execCmd('git', ['notes', '--ref=refs/notes/harness-origin', 'show', sha], root);
		if (note.ok && /"phase"\s*:\s*"(?:red|green)"/.test(note.stdout)) return true;
	}
	return false;
}

export async function rebaseOntoTargetLive(
	root: string,
	pr: PullRequestInfo,
	target: string,
	dryRun = false
): Promise<RebaseResult> {
	const fetched = execCmd('git', ['fetch', 'origin', target, pr.headRefName], root);
	if (!fetched.ok) return { ok: false, reason: `git fetch failed: ${fetched.stderr}` };
	try {
		return await withDetachedWorktree(root, `origin/${pr.headRefName}`, (worktree) =>
			rebaseInWorktree({ worktree, pr, target, dryRun })
		);
	} catch (error) {
		return { ok: false, reason: error instanceof Error ? error.message : String(error) };
	}
}

function rebaseInWorktree(ctx: {
	worktree: string;
	pr: PullRequestInfo;
	target: string;
	dryRun: boolean;
}): RebaseResult {
	const { worktree, pr, target, dryRun } = ctx;
	const rebased = execCmd('git', ['rebase', `origin/${target}`], worktree);
	if (!rebased.ok) {
		execCmd('git', ['rebase', '--abort'], worktree);
		return {
			ok: false,
			reason: `Rebase conflict onto origin/${target}: ${rebased.stderr || rebased.stdout}`
		};
	}
	if (!dryRun) {
		const lease = `--force-with-lease=refs/heads/${pr.headRefName}:${pr.headRefOid}`;
		const pushed = execCmd(
			'git',
			['push', lease, 'origin', `HEAD:refs/heads/${pr.headRefName}`],
			worktree
		);
		if (!pushed.ok) return { ok: false, reason: `Push after rebase failed: ${pushed.stderr}` };
	}
	const diff = execCmd('git', ['diff', '--name-only', `origin/${target}..HEAD`], worktree).stdout;
	return {
		ok: true,
		head: execCmd('git', ['rev-parse', 'HEAD'], worktree).stdout,
		base: execCmd('git', ['rev-parse', `origin/${target}`], worktree).stdout,
		tree: execCmd('git', ['rev-parse', 'HEAD^{tree}'], worktree).stdout,
		changedFiles: diff ? diff.split('\n').filter(Boolean) : []
	};
}

export async function runRulesCheckLive(
	root: string,
	input: RulesCheckInput
): Promise<GateCheckResult> {
	try {
		return await withDetachedWorktree(root, input.head, (worktree) =>
			runRulesInWorktree(worktree, input.changedFiles, input.partTests)
		);
	} catch (error) {
		return { ok: false, reason: error instanceof Error ? error.message : String(error) };
	}
}

function runRulesInWorktree(
	worktree: string,
	changedFiles: string[],
	partTests: string[]
): GateCheckResult {
	const checks: Array<[string, string[]]> = [
		['harness units check', ['src/index.ts', 'units', 'check']]
	];
	const rootTs = changedFiles.filter(
		(file) => !file.startsWith('packages/') && /\.[cm]?[jt]sx?$/.test(file)
	);
	if (rootTs.length) {
		checks.push([
			'root eslint',
			['x', '--no-install', 'eslint', '--no-warn-ignored', '--', ...rootTs]
		]);
	}
	if (changedFiles.some((file) => file.startsWith('packages/hub/'))) {
		checks.push(['packages/hub typecheck', ['run', '--cwd', 'packages/hub', 'typecheck']]);
		checks.push(['packages/hub audit', ['run', '--cwd', 'packages/hub', 'audit']]);
		const hubTests = partTests
			.filter((path) => path.startsWith('packages/hub/'))
			.map((path) => path.slice('packages/hub/'.length));
		if (hubTests.length) {
			checks.push([
				'packages/hub part tests',
				['run', '--cwd', 'packages/hub', 'test:unit', '--', ...hubTests]
			]);
		}
	}
	for (const [label, args] of checks) {
		const res = execCmd('bun', args, worktree);
		if (!res.ok) return { ok: false, reason: `${label} failed: ${res.stderr || res.stdout}` };
	}
	return { ok: true };
}
