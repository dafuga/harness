import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type {
	FailureItemInput,
	GateCheckResult,
	MergeMode,
	MergePartsDeps,
	PullRequestInfo,
	RebaseResult
} from './mergeParts.types';

function execCmd(bin: string, args: string[], cwd: string) {
	const result = spawnSync(bin, args, {
		cwd,
		encoding: 'utf8',
		env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' }
	});
	return {
		ok: result.status === 0,
		stdout: (result.stdout ?? '').trim(),
		stderr: (result.stderr ?? '').trim()
	};
}

function trackerBin(): string {
	const local = join(homedir(), '.local', 'bin', 'tracker');
	return existsSync(local) ? local : 'tracker';
}

function parseJsonSafe<T>(raw: string): T | undefined {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return undefined;
	}
}

async function readPrLive(root: string, pr: number): Promise<PullRequestInfo> {
	const fields =
		'number,title,headRefName,headRefOid,baseRefName,labels,state,isDraft,isCrossRepository';
	const res = execCmd('gh', ['pr', 'view', String(pr), '--json', fields], root);
	if (!res.ok) throw new ExpectedCliError(`Could not read PR #${pr}: ${res.stderr}`);
	const data = JSON.parse(res.stdout) as Omit<PullRequestInfo, 'labels'> & {
		labels: Array<{ name: string }>;
	};
	return { ...data, labels: data.labels.map((label) => label.name) };
}

async function readJudgingHostLive(root: string): Promise<string> {
	const config = parseJsonSafe<{ judging?: { host?: string } }>(
		readFileSync(join(root, 'harness.build.json'), 'utf8')
	);
	return config?.judging?.host ?? 'dcnuc3';
}

async function readReceiptLive(
	root: string,
	item: string,
	receiptRef?: string
): Promise<object | null | undefined> {
	if (receiptRef && existsSync(receiptRef)) {
		return parseJsonSafe<object>(readFileSync(receiptRef, 'utf8'));
	}
	const ref = receiptRef ?? `origin/build/${item}:build.json`;
	execCmd('git', ['fetch', 'origin', `build/${item}`], root);
	const res = execCmd('git', ['show', ref], root);
	return res.ok ? parseJsonSafe<object>(res.stdout) : undefined;
}

async function hasRegressionLoopNotesLive(
	root: string,
	pr: PullRequestInfo,
	target: string
): Promise<boolean> {
	execCmd('git', ['fetch', 'origin', target, pr.headRefName], root);
	execCmd('git', ['fetch', 'origin', 'refs/notes/harness:refs/notes/harness'], root);
	const revList = execCmd('git', ['rev-list', `origin/${target}..origin/${pr.headRefName}`], root);
	if (!revList.ok || !revList.stdout) return false;
	for (const sha of revList.stdout.split('\n').filter(Boolean)) {
		const note = execCmd('git', ['notes', '--ref=refs/notes/harness', 'show', sha], root);
		if (note.ok && /"phase"\s*:\s*"(?:red|green)"/.test(note.stdout)) return true;
	}
	return false;
}

async function rebaseOntoTargetLive(
	root: string,
	pr: PullRequestInfo,
	target: string,
	dryRun = false
): Promise<RebaseResult> {
	const fetched = execCmd('git', ['fetch', 'origin', target, pr.headRefName], root);
	if (!fetched.ok) return { ok: false, reason: `git fetch failed: ${fetched.stderr}` };
	const worktree = mkdtempSync(join(tmpdir(), 'harness-merge-part-'));
	const added = execCmd(
		'git',
		['worktree', 'add', '--detach', worktree, `origin/${pr.headRefName}`],
		root
	);
	if (!added.ok) {
		rmSync(worktree, { recursive: true, force: true });
		return { ok: false, reason: `git worktree add failed: ${added.stderr}` };
	}
	try {
		return rebaseInWorktree({ root, worktree, pr, target, dryRun });
	} finally {
		execCmd('git', ['worktree', 'remove', '--force', worktree], root);
		rmSync(worktree, { recursive: true, force: true });
	}
}

function rebaseInWorktree(ctx: {
	root: string;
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

async function runRulesCheckLive(
	root: string,
	changedFiles: string[],
	partTests: string[]
): Promise<GateCheckResult> {
	const checks: Array<[string, string[]]> = [
		['harness units check', ['src/index.ts', 'units', 'check']]
	];
	if (changedFiles.some((file) => !file.startsWith('packages/'))) {
		checks.push(['root harness audit', ['src/index.ts', 'audit', '.']]);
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
		const res = execCmd('bun', args, root);
		if (!res.ok) return { ok: false, reason: `${label} failed: ${res.stderr || res.stdout}` };
	}
	return { ok: true };
}

async function openFailureItemLive(root: string, input: FailureItemInput): Promise<string> {
	const bin = trackerBin();
	const title = `Auto-merge blocked: PR #${input.pr.number} (${input.gate})`;
	const note = `PR #${input.pr.number} (${input.pr.headRefName} @ ${input.pr.headRefOid.slice(0, 10)} -> ${input.target}) failed ${input.gate}: ${input.reason.slice(0, 300)}`;
	const existing = execCmd(
		bin,
		['check', `PR #${input.pr.number} (${input.gate})`, '--json'],
		root
	);
	const matchId = existing.ok
		? existing.stdout.match(/"id"\s*:\s*"([a-z0-9]{6,12})"/)?.[1]
		: undefined;
	if (matchId) {
		execCmd(bin, ['note', matchId, note], root);
		return matchId;
	}
	const added = execCmd(
		bin,
		['add', title, '--project', 'harness', '--notes', note, '--force', '--json'],
		root
	);
	if (!added.ok)
		throw new ExpectedCliError(`Failed to open tracker item: ${added.stderr || added.stdout}`);
	const parsed = parseJsonSafe<{ id?: string; item?: { id?: string } }>(added.stdout);
	return (
		parsed?.id ?? parsed?.item?.id ?? added.stdout.match(/\b([a-z0-9]{6,12})\b/)?.[1] ?? 'untracked'
	);
}

export function createLiveMergeDeps(root: string = process.cwd()): MergePartsDeps {
	return {
		readPr: (pr) => readPrLive(root, pr),
		readJudgingHost: () => readJudgingHostLive(root),
		readReceipt: (item, ref) => readReceiptLive(root, item, ref),
		hasRegressionLoopNotes: (pr, target) => hasRegressionLoopNotesLive(root, pr, target),
		rebaseOntoTarget: (pr, target, dryRun) => rebaseOntoTargetLive(root, pr, target, dryRun),
		runFocusedChecks: async (item, head) => {
			const res = execCmd(
				'bun',
				['run', 'check', '--item', item, '--commit', head, '--exact', '--json'],
				root
			);
			return res.ok
				? { ok: true, output: res.stdout }
				: { ok: false, reason: res.stderr || res.stdout };
		},
		runRulesCheck: (files, tests) => runRulesCheckLive(root, files, tests),
		mergePr: async (pr: number, mode: MergeMode, head: string) => {
			const flag = mode === 'merge' ? '--merge' : '--squash';
			const res = execCmd(
				'gh',
				['pr', 'merge', String(pr), flag, '--match-head-commit', head],
				root
			);
			if (!res.ok) throw new ExpectedCliError(`gh pr merge failed: ${res.stderr || res.stdout}`);
		},
		openFailureItem: (input) => openFailureItemLive(root, input)
	};
}
