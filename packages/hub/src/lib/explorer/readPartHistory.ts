import {
	branchesContaining,
	findGitRoot,
	findNearestOnMain,
	GIT_UNAVAILABLE_MESSAGE,
	loadMainAncestors,
	readGitLog,
	resolveCommitSha,
	resolveInternalRef,
	resolveMainRef,
	resolvePartFiles,
	SAFE_PART_RE,
	tryGit
} from './explorerGit';
import { readPartHistoryFromSnapshot } from './explorerGitSnapshotFallback';
import type {
	CommitStateKind,
	ExplorerReadResult,
	PartCommitSummary,
	PartHistoryResponse,
	ReadPartHistoryInput
} from './readPartHistory.types';

export type { ReadPartHistoryInput };

function behindMainCount(root: string, targetSha: string, mainRef: string): number {
	const raw = tryGit(root, ['rev-list', '--count', `${targetSha}..${mainRef}`]);
	return raw && /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
}

function classifyHistoryState(
	root: string,
	ctx: {
		mainRef: string | null;
		mainSet: Set<string>;
		targetSha: string | null;
		commits: PartCommitSummary[];
	}
): { state: CommitStateKind; behindMain: number | null; branch: string | null; pr: number | null } {
	const { mainRef, mainSet, targetSha, commits } = ctx;
	if (!targetSha || !mainRef) {
		return { state: 'latest', behindMain: 0, branch: mainRef ? 'main' : null, pr: null };
	}
	if (mainSet.has(targetSha)) {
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

function loadCommitsForHistory(
	gitRoot: string,
	mainRef: string | null,
	opts: { files: string[]; revSpec: string; limit?: number; mainSet: Set<string> }
) {
	if (!opts.files.length) return [];
	return readGitLog(gitRoot, mainRef, {
		revSpec: opts.revSpec,
		files: opts.files,
		limit: opts.limit,
		mainSet: opts.mainSet
	});
}

function loadHistoryData(
	gitRoot: string,
	files: string[],
	input: ReadPartHistoryInput
): ExplorerReadResult<PartHistoryResponse> {
	const mainRef = resolveMainRef(gitRoot);
	const mainSet = loadMainAncestors(gitRoot, mainRef);
	const rawCommit = input.commit?.trim();
	const requested = rawCommit ? resolveCommitSha(gitRoot, rawCommit) : null;
	if (rawCommit && !requested) {
		return {
			ok: false,
			code: 'COMMIT_NOT_FOUND',
			message: 'This commit is no longer on any branch.',
			nearestOnMain: findNearestOnMain(gitRoot, mainRef, files, mainSet)
		};
	}
	const targetSha = requested ?? resolveInternalRef(gitRoot, 'HEAD');
	const revSpec = requested ?? targetSha ?? mainRef ?? 'HEAD';
	const commits = loadCommitsForHistory(gitRoot, mainRef, {
		files,
		revSpec,
		limit: input.limit,
		mainSet
	});
	const meta = classifyHistoryState(gitRoot, { mainRef, mainSet, targetSha, commits });
	return {
		ok: true,
		data: {
			part: input.part.trim(),
			files,
			currentCommit: targetSha,
			...meta,
			commits,
			nearestOnMain:
				meta.state === 'detached' ? findNearestOnMain(gitRoot, mainRef, files, mainSet) : null,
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
		return input.gitSnapshot
			? readPartHistoryFromSnapshot(input.gitSnapshot, input)
			: { ok: false, code: 'GIT_UNAVAILABLE', message: GIT_UNAVAILABLE_MESSAGE };
	}
	const files = resolvePartFiles(gitRoot, input.snapshot, part);
	if (files === null) {
		return { ok: false, code: 'PART_NOT_FOUND', message: `Part "${part}" was not found.` };
	}
	return loadHistoryData(gitRoot, files, input);
}
