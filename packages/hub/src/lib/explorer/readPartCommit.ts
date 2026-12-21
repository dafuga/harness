import { shortCommit } from '$reports/helpers/strings/shortCommit';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import {
	branchesContaining,
	findGitRoot,
	findNearestOnMain,
	formatCommitEntry,
	isAncestorOf,
	readGitDiff,
	readGitLog,
	resolveCommitSha,
	resolveMainRef,
	resolvePartFiles,
	SAFE_PART_RE,
	tryGit
} from './explorerGit';
import { resolveCommitMeasures, resolveCommitScreenshots } from './readPartCommitMedia';
import type {
	CommitDetailResponse,
	ExplorerReadResult,
	PartCommitSummary
} from './readPartHistory.types';

const ORPHAN_MSG = 'This commit is no longer on any branch.';

export interface ReadCommitDetailInput {
	root: string;
	snapshot: LiveProjectPartsSnapshot;
	sha: string;
	from?: string | null;
	to?: string | null;
	part?: string | null;
	historyDir?: string;
}

function buildDetail(
	gitRoot: string,
	mainRef: string | null,
	summary: PartCommitSummary,
	ctx: {
		input: ReadCommitDetailInput;
		part: string | null;
		files: string[];
		fromSha: string | null;
		toSha: string;
	}
): CommitDetailResponse {
	const { input, part, files, fromSha, toSha } = ctx;
	const isMain = mainRef ? isAncestorOf(gitRoot, toSha, mainRef) : false;
	const branch = isMain ? 'main' : (branchesContaining(gitRoot, toSha)[0] ?? null);
	const onBranch = isMain || branch !== null;
	const parentSha = fromSha ?? resolveCommitSha(gitRoot, `${toSha}^`);
	const diffResult = readGitDiff(gitRoot, parentSha, toSha, files);
	const range = Boolean(fromSha);
	return {
		sha: toSha,
		shortSha: shortCommit(toSha),
		range,
		from: fromSha,
		to: toSha,
		part,
		onBranch,
		nearestOnMain: onBranch ? null : findNearestOnMain(gitRoot, mainRef, files),
		note: onBranch ? null : ORPHAN_MSG,
		message: summary.message,
		author: summary.author,
		time: summary.time,
		branch,
		isMain,
		pr: summary.pr,
		commits: range
			? readGitLog(gitRoot, mainRef, { revSpec: `${fromSha}..${toSha}`, files })
			: [summary],
		files: diffResult.files,
		totalAdded: diffResult.files.reduce((sum, f) => sum + f.added, 0),
		totalDeleted: diffResult.files.reduce((sum, f) => sum + f.deleted, 0),
		diff: diffResult.diff,
		diffTruncated: diffResult.diffTruncated,
		screenshots: resolveCommitScreenshots(input.snapshot, part, parentSha, toSha),
		measures: resolveCommitMeasures(part, parentSha, toSha, input.historyDir),
		tests: summary.tests
	};
}

function loadCommitSummary(gitRoot: string, mainRef: string | null, sha: string | null) {
	if (!sha) return null;
	const line = tryGit(gitRoot, ['show', '-s', '--format=%H%x00%an%x00%aI%x00%s', sha]);
	return line ? formatCommitEntry(gitRoot, mainRef, line) : null;
}

function loadCommitTarget(gitRoot: string, files: string[], input: ReadCommitDetailInput) {
	const mainRef = resolveMainRef(gitRoot);
	const toSha = resolveCommitSha(gitRoot, input.to?.trim() || input.sha.trim());
	const fromRaw = input.from?.trim() || '';
	const fromSha = fromRaw ? resolveCommitSha(gitRoot, fromRaw) : null;
	const summary = loadCommitSummary(gitRoot, mainRef, toSha);
	if (!toSha || (fromRaw && !fromSha) || !summary) {
		return {
			ok: false as const,
			code: 'COMMIT_NOT_FOUND' as const,
			message: ORPHAN_MSG,
			nearestOnMain: findNearestOnMain(gitRoot, mainRef, files)
		};
	}
	return { ok: true as const, mainRef, toSha, fromSha, summary };
}

/** Read real file stats, unified diff, screenshot refs and speed deltas for one commit or range. */
export function readCommitDetail(
	input: ReadCommitDetailInput
): ExplorerReadResult<CommitDetailResponse> {
	const gitRoot = findGitRoot(input.root);
	if (!gitRoot) {
		return { ok: false, code: 'GIT_UNAVAILABLE', message: 'Git history is not available.' };
	}
	const part = input.part?.trim() || null;
	if (part && !SAFE_PART_RE.test(part)) {
		return { ok: false, code: 'INVALID_PART', message: 'Invalid part identifier.' };
	}
	const files = part ? (resolvePartFiles(gitRoot, input.snapshot, part) ?? []) : [];
	const target = loadCommitTarget(gitRoot, files, input);
	if (!target.ok) return target;
	return {
		ok: true,
		data: buildDetail(gitRoot, target.mainRef, target.summary, {
			input,
			part,
			files,
			fromSha: target.fromSha,
			toSha: target.toSha
		})
	};
}
