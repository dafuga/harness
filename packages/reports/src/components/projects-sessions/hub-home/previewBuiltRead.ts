import { fetchProjectBuiltStatus } from '$reports/lib/projects-sessions/hub-home/BuildStatusFactory';
import type {
	BuildBadgeData,
	BuildProgressData,
	CommitStateInfo,
	CommitSummary
} from './commitBuild.types';
import type { TestStatusData } from './testRun.types';

export interface PreviewBuiltSummary {
	readonly commit: CommitSummary | null;
	readonly commitState: CommitStateInfo | null;
	readonly build: BuildBadgeData | null;
	readonly buildProgress: BuildProgressData | null;
	readonly test: TestStatusData | null;
}

const EMPTY: PreviewBuiltSummary = {
	commit: null,
	commitState: null,
	build: null,
	buildProgress: null,
	test: null
};

function findMatchedPart(
	parts: readonly BuildBadgeData[],
	partHint?: string | null
): BuildBadgeData | null {
	const needle = partHint?.trim().toLowerCase() ?? '';
	if (!needle) return null;
	return parts.find((part) => part.partId.toLowerCase() === needle) ?? null;
}

function buildCommitSummary(
	shaRaw?: string | null,
	branchRaw?: string | null
): CommitSummary | null {
	const sha = shaRaw?.trim() ?? '';
	if (!sha) return null;
	const branch = branchRaw?.trim() ?? '';
	return { sha, message: branch, author: '', time: '', branch };
}

function commitStateFor(
	commit: CommitSummary | null,
	branchRaw?: string | null
): CommitStateInfo | null {
	return commit && branchRaw?.trim() === 'main' ? { state: 'main' } : null;
}

/** Read project built/commit/test summary through the page engine transport; never fabricates numbers. */
export async function loadPreviewBuilt(
	projectId: string,
	partHint?: string | null,
	send?: typeof fetch
): Promise<PreviewBuiltSummary> {
	if (!send || !projectId.trim()) return EMPTY;
	try {
		const view = await fetchProjectBuiltStatus(projectId, send);
		const build = findMatchedPart(view.parts, partHint);
		const commit = buildCommitSummary(view.commit, view.branch);
		const test = build ? (view.partTests?.[build.partId]?.badge ?? null) : null;
		return {
			commit,
			commitState: commitStateFor(commit, view.branch),
			build,
			buildProgress: view.progress,
			test
		};
	} catch {
		return EMPTY;
	}
}
