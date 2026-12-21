import { shortCommit } from '$reports/helpers/strings/shortCommit';
import { SAFE_PART_RE, SAFE_SHA_RE } from './explorerGit';
import type { ExploreGitSnapshot } from './explorerGitSnapshot';
import { resolveCommitMeasures, resolveCommitScreenshots } from './readPartCommitMedia';
import type {
	CommitDetailResponse,
	CommitStateKind,
	ExplorerReadResult,
	PartCommitSummary,
	PartHistoryResponse,
	ReadCommitDetailInput,
	ReadPartHistoryInput
} from './readPartHistory.types';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const SNAPSHOT_DIFF_NOTE = 'Full diff is only on a computer with the code.';
const MISSING_COMMIT_NOTE = 'This commit is no longer on any branch.';

function hasPartInCatalog(input: ReadPartHistoryInput, part: string): boolean {
	return (
		input.snapshot.pages.some((p) => p.name === part) ||
		input.snapshot.components.some((c) => c.name === part) ||
		input.snapshot.factories.some((f) => f.name === part)
	);
}

function matchCommit(commits: PartCommitSummary[], raw: string): PartCommitSummary | null {
	if (!SAFE_SHA_RE.test(raw)) return null;
	const needle = raw.toLowerCase();
	return commits.find((c) => c.sha === needle || c.sha.startsWith(needle)) ?? null;
}

function classifySnapshotState(
	commits: PartCommitSummary[],
	targetIdx: number,
	headBranch: string | null
): { state: CommitStateKind; behindMain: number | null; branch: string | null; pr: number | null } {
	const target = targetIdx >= 0 ? commits[targetIdx] : commits[0];
	if (!target) {
		return { state: 'latest', behindMain: 0, branch: headBranch, pr: null };
	}
	if (target.isMain) {
		const behind = targetIdx > 0 ? targetIdx : 0;
		return {
			state: behind > 0 ? 'behind' : 'latest',
			behindMain: behind,
			branch: 'main',
			pr: null
		};
	}
	if (target.branch) {
		return { state: 'branch', behindMain: null, branch: target.branch, pr: target.pr };
	}
	return { state: 'detached', behindMain: null, branch: null, pr: null };
}

function historyNoteFor(state: CommitStateKind, fileCount: number): string | null {
	if (state === 'detached') return MISSING_COMMIT_NOTE;
	return fileCount === 0 ? 'No source files recorded for this part.' : null;
}

function nearestMain(commits: PartCommitSummary[]): PartCommitSummary | null {
	return commits.find((c) => c.isMain) ?? null;
}

function buildSnapshotHistoryData(
	part: string,
	files: string[],
	allCommits: PartCommitSummary[],
	options: {
		targetIdx: number;
		limit: number;
		headCommit: string | null;
		headBranch: string | null;
	}
): PartHistoryResponse {
	const commits = allCommits.slice(options.targetIdx, options.targetIdx + options.limit);
	const currentCommit = commits[0]?.sha ?? options.headCommit;
	const meta = classifySnapshotState(allCommits, options.targetIdx, options.headBranch);
	return {
		part,
		files,
		currentCommit,
		...meta,
		commits,
		nearestOnMain: meta.state === 'detached' ? nearestMain(allCommits) : null,
		note: historyNoteFor(meta.state, files.length)
	};
}

function resolveHistoryStart(
	allCommits: PartCommitSummary[],
	rawCommit: string | undefined
): { ok: true; targetIdx: number } | { ok: false; nearestOnMain: PartCommitSummary | null } {
	if (!rawCommit) return { ok: true, targetIdx: 0 };
	const matched = matchCommit(allCommits, rawCommit);
	if (!matched) return { ok: false, nearestOnMain: nearestMain(allCommits) };
	return { ok: true, targetIdx: allCommits.findIndex((c) => c.sha === matched.sha) };
}

function readSnapshotLimit(raw?: number): number {
	return Math.max(1, Math.min(raw ?? DEFAULT_LIMIT, MAX_LIMIT));
}

function snapshotHistoryOptions(
	gitSnapshot: ExploreGitSnapshot,
	targetIdx: number,
	rawLimit?: number
) {
	return {
		targetIdx,
		limit: readSnapshotLimit(rawLimit),
		headCommit: gitSnapshot.head?.commit ?? null,
		headBranch: gitSnapshot.head?.branch ?? null
	};
}

/** Read part commit history from a deploy-time snapshot when `.git` is absent. */
export function readPartHistoryFromSnapshot(
	gitSnapshot: ExploreGitSnapshot,
	input: ReadPartHistoryInput
): ExplorerReadResult<PartHistoryResponse> {
	const part = input.part.trim();
	const entry = gitSnapshot.parts[part];
	if (!entry && !hasPartInCatalog(input, part)) {
		return { ok: false, code: 'PART_NOT_FOUND', message: `Part "${part}" was not found.` };
	}
	const allCommits = entry?.commits ?? [];
	const start = resolveHistoryStart(allCommits, input.commit?.trim());
	if (!start.ok) {
		return {
			ok: false,
			code: 'COMMIT_NOT_FOUND',
			message: MISSING_COMMIT_NOTE,
			nearestOnMain: start.nearestOnMain
		};
	}
	const opts = snapshotHistoryOptions(gitSnapshot, start.targetIdx, input.limit);
	return { ok: true, data: buildSnapshotHistoryData(part, entry?.files ?? [], allCommits, opts) };
}

function findCommitInSnapshot(
	gitSnapshot: ExploreGitSnapshot,
	shaRaw: string,
	part: string | null
): { summary: PartCommitSummary | null; nearestOnMain: PartCommitSummary | null } {
	const partCommits = part ? (gitSnapshot.parts[part]?.commits ?? []) : null;
	const pool = partCommits ?? Object.values(gitSnapshot.parts).flatMap((p) => p.commits);
	return { summary: matchCommit(pool, shaRaw), nearestOnMain: nearestMain(pool) };
}

function buildSnapshotCommitDetail(
	summary: PartCommitSummary,
	nearestOnMain: PartCommitSummary | null,
	input: ReadCommitDetailInput,
	part: string | null
): CommitDetailResponse {
	const fromSha = input.from?.trim() || null;
	const onBranch = summary.isMain || summary.branch !== null;
	return {
		sha: summary.sha,
		shortSha: shortCommit(summary.sha),
		range: Boolean(fromSha),
		from: fromSha,
		to: summary.sha,
		part,
		onBranch,
		nearestOnMain: onBranch ? null : nearestOnMain,
		note: onBranch ? SNAPSHOT_DIFF_NOTE : MISSING_COMMIT_NOTE,
		message: summary.message,
		author: summary.author,
		time: summary.time,
		branch: summary.branch,
		isMain: summary.isMain,
		pr: summary.pr,
		commits: [summary],
		files: [],
		totalAdded: 0,
		totalDeleted: 0,
		diff: '',
		diffTruncated: false,
		screenshots: resolveCommitScreenshots(input.snapshot, part, fromSha, summary.sha),
		measures: resolveCommitMeasures(part, fromSha, summary.sha, input.historyDir),
		tests: summary.tests
	};
}

/** Read commit metadata from a deploy-time snapshot when `.git` is absent. */
export function readCommitDetailFromSnapshot(
	gitSnapshot: ExploreGitSnapshot,
	input: ReadCommitDetailInput
): ExplorerReadResult<CommitDetailResponse> {
	const part = input.part?.trim() || null;
	if (part && !SAFE_PART_RE.test(part)) {
		return { ok: false, code: 'INVALID_PART', message: 'Invalid part identifier.' };
	}
	const targetSha = input.to?.trim() || input.sha.trim();
	const { summary, nearestOnMain } = findCommitInSnapshot(gitSnapshot, targetSha, part);
	if (!summary) {
		return { ok: false, code: 'COMMIT_NOT_FOUND', message: MISSING_COMMIT_NOTE, nearestOnMain };
	}
	return { ok: true, data: buildSnapshotCommitDetail(summary, nearestOnMain, input, part) };
}
