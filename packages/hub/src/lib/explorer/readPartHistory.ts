import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import {
	branchesContaining,
	findGitRoot,
	findNearestOnMain,
	isAncestorOf,
	readGitLog,
	resolveCommitSha,
	resolveMainRef,
	resolvePartFiles,
	SAFE_PART_RE,
	tryGit
} from './explorerGit';
import type {
	CommitStateKind,
	ExplorerReadResult,
	PartCommitSummary,
	PartHistoryResponse
} from './readPartHistory.types';

export interface ReadPartHistoryInput {
	root: string;
	snapshot: LiveProjectPartsSnapshot;
	part: string;
	commit?: string | null;
	limit?: number;
}

function behindMainCount(root: string, targetSha: string, mainRef: string): number {
	const raw = tryGit(root, ['rev-list', '--count', `${targetSha}..${mainRef}`]);
	return raw && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
}

function classifyHistoryState(
	root: string,
	mainRef: string | null,
	targetSha: string | null,
	commits: PartCommitSummary[]
): { state: CommitStateKind; behindMain: number | null; branch: string | null; pr: number | null } {
	if (!targetSha || !mainRef) {
		return { state: 'latest', behindMain: 0, branch: mainRef ? 'main' : null, pr: null };
	}
	if (isAncestorOf(root, targetSha, mainRef)) {
		const behind = behindMainCount(root, targetSha, mainRef);
		return {
			state: behind > 0 ? 'behind' : 'latest',
			behindMain: behind,
			branch: 'main',
			pr: null
		};
	}
	const branch = branchesContaining(root, targetSha)[0];
	if (branch) {
		const head = commits.find((c) => c.sha === targetSha) ?? commits[0];
		return { state: 'branch', behindMain: null, branch, pr: head?.pr ?? null };
	}
	return { state: 'detached', behindMain: null, branch: null, pr: null };
}

function historyNote(state: CommitStateKind, fileCount: number): string | null {
	if (state === 'detached') return 'This commit is no longer on any branch.';
	return fileCount === 0 ? 'No source files recorded for this part.' : null;
}

function loadHistoryData(
	gitRoot: string,
	files: string[],
	input: ReadPartHistoryInput
): ExplorerReadResult<PartHistoryResponse> {
	const mainRef = resolveMainRef(gitRoot);
	const rawCommit = input.commit?.trim();
	const requested = rawCommit ? resolveCommitSha(gitRoot, rawCommit) : null;
	if (rawCommit && !requested) {
		return {
			ok: false,
			code: 'COMMIT_NOT_FOUND',
			message: 'This commit is no longer on any branch.',
			nearestOnMain: findNearestOnMain(gitRoot, mainRef, files)
		};
	}
	const targetSha = requested ?? resolveCommitSha(gitRoot, 'HEAD');
	const revSpec = requested ?? mainRef ?? 'HEAD';
	const commits = files.length
		? readGitLog(gitRoot, mainRef, { revSpec, files, limit: input.limit })
		: [];
	const meta = classifyHistoryState(gitRoot, mainRef, targetSha, commits);
	const nearestOnMain =
		meta.state === 'detached' ? findNearestOnMain(gitRoot, mainRef, files) : null;
	return {
		ok: true,
		data: {
			part: input.part.trim(),
			files,
			currentCommit: targetSha,
			...meta,
			commits,
			nearestOnMain,
			note: historyNote(meta.state, files.length)
		}
	};
}

/** Read real git commits touching a catalog part's files, newest first, without author emails. */
export function readPartHistory(
	input: ReadPartHistoryInput
): ExplorerReadResult<PartHistoryResponse> {
	const part = input.part.trim();
	if (!SAFE_PART_RE.test(part)) {
		return { ok: false, code: 'INVALID_PART', message: 'Invalid part identifier.' };
	}
	const gitRoot = findGitRoot(input.root);
	if (!gitRoot) {
		return { ok: false, code: 'GIT_UNAVAILABLE', message: 'Git history is not available.' };
	}
	const files = resolvePartFiles(gitRoot, input.snapshot, part);
	if (files === null) {
		return { ok: false, code: 'PART_NOT_FOUND', message: `Part "${part}" was not found.` };
	}
	return loadHistoryData(gitRoot, files, input);
}
