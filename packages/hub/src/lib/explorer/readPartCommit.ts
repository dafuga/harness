import { shortCommit } from '$reports/helpers/strings/shortCommit';
import {
	findGitRoot,
	findNearestOnMain,
	GIT_UNAVAILABLE_MESSAGE,
	hydrateCommitLines,
	loadMainAncestors,
	readGitDiff,
	readGitLog,
	resolveCommitSha,
	resolveInternalRef,
	resolveMainRef,
	resolvePartFiles,
	SAFE_PART_RE,
	tryGit
} from './explorerGit';
import { readCommitDetailFromSnapshot } from './explorerGitSnapshotFallback';
import { resolveCommitMeasures, resolveCommitScreenshots } from './readPartCommitMedia';
import type {
	CommitDetailResponse,
	ExplorerReadResult,
	PartCommitSummary,
	ReadCommitDetailInput
} from './readPartHistory.types';

export type { ReadCommitDetailInput };

const ORPHAN_MSG = 'This commit is no longer on any branch.';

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
		mainSet: Set<string>;
	}
): CommitDetailResponse {
	const { input, part, files, fromSha, toSha, mainSet } = ctx;
	const onBranch = summary.isMain || summary.branch !== null;
	const parentSha = fromSha ?? resolveInternalRef(gitRoot, `${toSha}^`);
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
		nearestOnMain: onBranch ? null : findNearestOnMain(gitRoot, mainRef, files, mainSet),
		note: onBranch ? null : ORPHAN_MSG,
		message: summary.message,
		author: summary.author,
		time: summary.time,
		branch: summary.branch,
		isMain: summary.isMain,
		pr: summary.pr,
		commits: range
			? readGitLog(gitRoot, mainRef, { revSpec: `${fromSha}..${toSha}`, files, mainSet })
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

function loadCommitSummary(
	gitRoot: string,
	mainRef: string | null,
	sha: string | null,
	mainSet: Set<string>
) {
	if (!sha) return null;
	const line = tryGit(gitRoot, ['show', '-s', '--format=%H%x00%an%x00%aI%x00%s', sha]);
	return line ? (hydrateCommitLines(gitRoot, mainRef, [line], mainSet)[0] ?? null) : null;
}

function loadCommitTarget(gitRoot: string, files: string[], input: ReadCommitDetailInput) {
	const mainRef = resolveMainRef(gitRoot);
	const mainSet = loadMainAncestors(gitRoot, mainRef);
	const toSha = resolveCommitSha(gitRoot, input.to?.trim() || input.sha.trim());
	const fromRaw = input.from?.trim() || '';
	const fromSha = fromRaw ? resolveCommitSha(gitRoot, fromRaw) : null;
	const summary = loadCommitSummary(gitRoot, mainRef, toSha, mainSet);
	if (!toSha || (fromRaw && !fromSha) || !summary) {
		return {
			ok: false as const,
			code: 'COMMIT_NOT_FOUND' as const,
			message: ORPHAN_MSG,
			nearestOnMain: findNearestOnMain(gitRoot, mainRef, files, mainSet)
		};
	}
	return { ok: true as const, mainRef, mainSet, toSha, fromSha, summary };
}

/** Read real file stats, unified diff, screenshot refs and speed deltas for one commit or range. */
export function readCommitDetail(
	input: ReadCommitDetailInput
): ExplorerReadResult<CommitDetailResponse> {
	const gitRoot = findGitRoot(input.root);
	if (!gitRoot) {
		return input.gitSnapshot
			? readCommitDetailFromSnapshot(input.gitSnapshot, input)
			: { ok: false, code: 'GIT_UNAVAILABLE', message: GIT_UNAVAILABLE_MESSAGE };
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
			toSha: target.toSha,
			mainSet: target.mainSet
		})
	};
}
