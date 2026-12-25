import { execFileSync } from 'node:child_process';
import type { PartCommitTestResult } from './readPartHistory.types';

const MAX_NAMED_BRANCHES = 25;
const MAX_BATCH_BUFFER = 64 * 1024 * 1024;

function execGit(root: string, args: string[], input?: string): Buffer | null {
	try {
		return execFileSync('git', args, {
			cwd: root,
			input,
			maxBuffer: MAX_BATCH_BUFFER,
			stdio: ['pipe', 'pipe', 'ignore']
		});
	} catch {
		return null;
	}
}

function toCount(value: unknown): number {
	return typeof value === 'number' && value >= 0 ? Math.trunc(value) : 0;
}

function resolveTestStatus(
	raw: unknown,
	passed: number,
	failed: number,
	total: number
): PartCommitTestResult['status'] {
	if (raw === 'failed' || failed > 0) return 'failed';
	if (raw === 'passed' || (total > 0 && passed === total)) return 'passed';
	return 'unknown';
}

function parseNoteJson(text: string): PartCommitTestResult | null {
	try {
		const data = JSON.parse(text) as Record<string, unknown>;
		const passed = toCount(data.passed);
		const failed = toCount(data.failed);
		const total =
			typeof data.total === 'number' && data.total >= 0 ? toCount(data.total) : passed + failed;
		if (total === 0 && data.status !== 'passed' && data.status !== 'failed') return null;
		const status = resolveTestStatus(data.status, passed, failed, total);
		return { total, passed, failed, status, source: 'git-notes' };
	} catch {
		return null;
	}
}

function applyBatchNote(
	result: Map<string, PartCommitTestResult>,
	noteToCommit: Map<string, string>,
	oid: string,
	body: string
) {
	const commit = noteToCommit.get(oid);
	const parsed = commit ? parseNoteJson(body) : null;
	if (commit && parsed) result.set(commit, parsed);
}

function parseCatFileBatch(output: Buffer, noteToCommit: Map<string, string>) {
	const result = new Map<string, PartCommitTestResult>();
	let offset = 0;
	while (offset < output.length) {
		const nl = output.indexOf(0x0a, offset);
		if (nl < 0) break;
		const [oid = '', kind = '', sizeRaw = ''] = output
			.subarray(offset, nl)
			.toString('utf8')
			.split(' ');
		offset = nl + 1;
		const size = Number(sizeRaw);
		if (kind === 'missing' || !Number.isInteger(size) || size < 0) continue;
		applyBatchNote(
			result,
			noteToCommit,
			oid,
			output.subarray(offset, offset + size).toString('utf8')
		);
		offset += size + 1;
	}
	return result;
}

/** Load recorded git-notes test summaries for target commits using at most 2 git calls. */
export function loadNotesMap(
	root: string,
	shas: Iterable<string>
): Map<string, PartCommitTestResult> {
	const wanted = new Set(shas);
	if (wanted.size === 0) return new Map();
	const listBuf = execGit(root, ['notes', '--ref=refs/notes/harness', 'list']);
	if (!listBuf) return new Map();
	const noteToCommit = new Map<string, string>();
	for (const line of listBuf.toString('utf8').split('\n')) {
		const [noteSha = '', commitSha = ''] = line.trim().split(/\s+/);
		if (noteSha && wanted.has(commitSha)) noteToCommit.set(noteSha, commitSha);
	}
	if (noteToCommit.size === 0) return new Map();
	const batchBuf = execGit(
		root,
		['cat-file', '--batch'],
		`${[...noteToCommit.keys()].join('\n')}\n`
	);
	return batchBuf ? parseCatFileBatch(batchBuf, noteToCommit) : new Map();
}

/** Load the ancestor set of mainRef with a single `git rev-list` call. */
export function loadMainAncestors(root: string, mainRef: string | null): Set<string> {
	if (!mainRef) return new Set();
	const buf = execGit(root, ['rev-list', mainRef]);
	if (!buf) return new Set();
	return new Set(
		buf
			.toString('utf8')
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean)
	);
}

/** Each wanted commit gets the first branch, in the order given, that contains it. */
function mapBranches(
	root: string,
	mainRef: string | null,
	tips: string[][],
	wanted: Set<string>
): Map<string, string> {
	const map = new Map<string, string>();
	const range = [...tips.map(([tip]) => tip), ...(mainRef ? [`^${mainRef}`] : [])];
	const buf = execGit(root, ['rev-list', '--parents', '--stdin'], `${range.join('\n')}\n`);
	const parents = new Map(
		(buf?.toString('utf8').split('\n') ?? []).map((line) => {
			const [sha = '', ...up] = line.split(' ');
			return [sha, up] as const;
		})
	);
	// A commit leaves the graph once a branch reaches it, so later branches stop there.
	for (const [tip, branch] of tips) {
		const stack = [tip!];
		for (let sha = stack.pop(); sha && map.size < wanted.size; sha = stack.pop()) {
			const up = parents.get(sha);
			if (!up) continue;
			parents.delete(sha);
			if (wanted.has(sha)) map.set(sha, branch!);
			stack.push(...up);
		}
	}
	return map;
}

/** Map non-main commit SHAs to a containing local branch with two git calls. */
export function loadNonMainBranchMap(
	root: string,
	mainRef: string | null,
	nonMainShas: string[]
): Map<string, string> {
	const wanted = new Set(nonMainShas);
	if (wanted.size === 0) return new Map();
	const refsBuf = execGit(root, [
		'for-each-ref',
		'--format=%(objectname) %(refname:short)',
		'refs/heads'
	]);
	const tips = (refsBuf?.toString('utf8').split('\n') ?? [])
		.filter(Boolean)
		.map((line) => line.split(' '));
	const others = tips.filter(([, branch]) => branch !== 'main');
	// With few branches `main` is never named; with many it may be, as `branch --contains` did.
	return mapBranches(root, mainRef, others.length > MAX_NAMED_BRANCHES ? tips : others, wanted);
}
