import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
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

async function readPrLive(root: string, pr: number): Promise<PullRequestInfo> {
	const fields = 'number,title,headRefName,headRefOid,baseRefName,labels,state';
	const res = execCmd('gh', ['pr', 'view', String(pr), '--json', fields], root);
	if (!res.ok) throw new ExpectedCliError(`Could not read PR #${pr}: ${res.stderr}`);
	const data = JSON.parse(res.stdout) as Omit<PullRequestInfo, 'labels'> & {
		labels: Array<{ name: string }>;
	};
	return { ...data, labels: data.labels.map((label) => label.name) };
}

async function readJudgingHostLive(root: string): Promise<string> {
	const config = JSON.parse(readFileSync(join(root, 'harness.build.json'), 'utf8')) as {
		judging?: { host?: string };
	};
	return config.judging?.host ?? 'dcnuc3';
}

async function readReceiptLive(
	root: string,
	item: string,
	receiptRef?: string
): Promise<object | null | undefined> {
	if (receiptRef && existsSync(receiptRef))
		return JSON.parse(readFileSync(receiptRef, 'utf8')) as object;
	const ref = receiptRef ?? `origin/build/${item}:build.json`;
	execCmd('git', ['fetch', 'origin', `build/${item}`], root);
	const res = execCmd('git', ['show', ref], root);
	return res.ok ? (JSON.parse(res.stdout) as object) : undefined;
}

async function rebaseOntoTargetLive(
	root: string,
	pr: PullRequestInfo,
	target: string
): Promise<RebaseResult> {
	const fetched = execCmd('git', ['fetch', 'origin', target, pr.headRefName], root);
	if (!fetched.ok) return { ok: false, reason: `git fetch failed: ${fetched.stderr}` };
	const checked = execCmd(
		'git',
		['checkout', '-B', pr.headRefName, `origin/${pr.headRefName}`],
		root
	);
	if (!checked.ok) return { ok: false, reason: `git checkout failed: ${checked.stderr}` };
	const rebased = execCmd('git', ['rebase', `origin/${target}`], root);
	if (!rebased.ok) {
		execCmd('git', ['rebase', '--abort'], root);
		return {
			ok: false,
			reason: `Rebase conflict onto origin/${target}: ${rebased.stderr || rebased.stdout}`
		};
	}
	const pushed = execCmd('git', ['push', '--force-with-lease', 'origin', pr.headRefName], root);
	if (!pushed.ok) return { ok: false, reason: `Push after rebase failed: ${pushed.stderr}` };
	const diff = execCmd('git', ['diff', '--name-only', `origin/${target}..HEAD`], root).stdout;
	return {
		ok: true,
		head: execCmd('git', ['rev-parse', 'HEAD'], root).stdout,
		base: execCmd('git', ['rev-parse', `origin/${target}`], root).stdout,
		tree: execCmd('git', ['rev-parse', 'HEAD^{tree}'], root).stdout,
		changedFiles: diff ? diff.split('\n').filter(Boolean) : []
	};
}

async function runRulesCheckLive(
	root: string,
	changedFiles: string[],
	partTests: string[]
): Promise<GateCheckResult> {
	const units = execCmd('bun', ['src/index.ts', 'units', 'check'], root);
	if (!units.ok)
		return { ok: false, reason: `harness units check failed: ${units.stderr || units.stdout}` };
	if (!changedFiles.some((file) => file.startsWith('packages/hub/'))) return { ok: true };
	const checks: Array<[string, string[]]> = [
		['packages/hub typecheck', ['run', '--cwd', 'packages/hub', 'typecheck']],
		['packages/hub audit', ['run', '--cwd', 'packages/hub', 'audit']]
	];
	const hubTests = partTests
		.filter((path) => path.startsWith('packages/hub/'))
		.map((path) => path.slice('packages/hub/'.length));
	if (hubTests.length) {
		checks.push([
			'packages/hub part tests',
			['run', '--cwd', 'packages/hub', 'test:unit', '--', ...hubTests]
		]);
	}
	for (const [label, args] of checks) {
		const res = execCmd('bun', args, root);
		if (!res.ok) return { ok: false, reason: `${label} failed: ${res.stderr || res.stdout}` };
	}
	return { ok: true };
}

async function hasRegressionLoopNotesLive(
	root: string,
	base: string,
	head: string
): Promise<boolean> {
	const revList = execCmd('git', ['rev-list', `${base}..${head}`], root);
	if (!revList.ok || !revList.stdout) return false;
	for (const sha of revList.stdout.split('\n').filter(Boolean)) {
		const note = execCmd('git', ['notes', '--ref=refs/notes/harness/history', 'show', sha], root);
		if (note.ok && /"phase"\s*:\s*"(?:red|green)"/.test(note.stdout)) return true;
	}
	return false;
}

export function createLiveMergeDeps(root: string = process.cwd()): MergePartsDeps {
	return {
		readPr: (pr) => readPrLive(root, pr),
		readJudgingHost: () => readJudgingHostLive(root),
		readReceipt: (item, ref) => readReceiptLive(root, item, ref),
		rebaseOntoTarget: (pr, target) => rebaseOntoTargetLive(root, pr, target),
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
		hasRegressionLoopNotes: (base, head) => hasRegressionLoopNotesLive(root, base, head),
		mergePr: async (pr: number, mode: MergeMode, head: string) => {
			const flag = mode === 'merge' ? '--merge' : '--squash';
			const res = execCmd(
				'gh',
				['pr', 'merge', String(pr), flag, '--match-head-commit', head],
				root
			);
			if (!res.ok) throw new ExpectedCliError(`gh pr merge failed: ${res.stderr || res.stdout}`);
		},
		openFailureItem: async (input: FailureItemInput) => {
			const title = `Auto-merge blocked: PR #${input.pr.number} (${input.gate})`;
			const note = `PR #${input.pr.number} (${input.pr.headRefName} -> ${input.target}) failed ${input.gate} gate: ${input.reason.slice(0, 300)}`;
			const res = execCmd(
				trackerBin(),
				['add', title, '--project', 'harness', '--note', note],
				root
			);
			return res.stdout.match(/\b([a-z0-9]{6,10})\b/)?.[1] ?? 'untracked';
		}
	};
}
