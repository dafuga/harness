// @harness-uid u_zldj3pxkzj
// @harness-uid u_mp915merge
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import {
	execCmd,
	hasRegressionLoopNotesLive,
	rebaseOntoTargetLive,
	runRulesCheckLive
} from './liveMergeGit';
import type {
	FailureItemInput,
	MergeMode,
	MergePartsDeps,
	PullRequestInfo
} from './mergeParts.types';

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

function findOpenDuplicateId(stdout: string, title: string): string | undefined {
	const parsed = parseJsonSafe<{
		open?: Array<{ id?: string; title?: string }>;
		items?: Array<{ id?: string; title?: string; status?: string }>;
	}>(stdout);
	const candidates =
		parsed?.open ?? parsed?.items?.filter((item) => item.status !== 'ignored') ?? [];
	const exact = candidates.find((item) => item.title === title && item.id);
	return exact?.id;
}

async function openFailureItemLive(root: string, input: FailureItemInput): Promise<string> {
	const bin = trackerBin();
	const title = `Auto-merge blocked: PR #${input.pr.number} (${input.gate})`;
	const note = `PR #${input.pr.number} (${input.pr.headRefName} @ ${input.pr.headRefOid.slice(0, 10)} -> ${input.target}) failed ${input.gate}: ${input.reason.slice(0, 300)}`;
	const existing = execCmd(bin, ['check', title, '--json'], root);
	// `tracker check` exits 5 when open matches exist and 0 when none exist.
	const matchId =
		existing.status === 0 || existing.status === 5
			? findOpenDuplicateId(existing.stdout, title)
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
	if (!added.ok) {
		throw new ExpectedCliError(`Failed to open tracker item: ${added.stderr || added.stdout}`);
	}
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
		runRulesCheck: (input) => runRulesCheckLive(root, input),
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
