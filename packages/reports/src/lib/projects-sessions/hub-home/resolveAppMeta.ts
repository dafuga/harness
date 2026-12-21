import type { CommitBranchState } from '../../../components/projects-sessions/hub-home/commitBuild.types';
import type {
	PartCommitBuildData,
	PartCommitInfo,
	ProjectCommitBuildContext
} from '../../../components/projects-sessions/hub-home/partCommitBuild.types';

function branchState(branch: string | null): CommitBranchState {
	if (branch === 'main') return 'main';
	return branch ? 'branch' : 'detached';
}

function projectCommitFallback(context: ProjectCommitBuildContext): PartCommitInfo | null {
	if (!context.projectCommit) return null;
	const branch = context.projectBranch ?? null;
	return {
		commit: {
			sha: context.projectCommit,
			message: '',
			author: '',
			time: '',
			branch: branch ?? 'detached'
		},
		stateInfo: { state: branchState(branch), branch }
	};
}

function pickHydratedCommit(context: ProjectCommitBuildContext): PartCommitInfo | null {
	const hydrated = Object.values(context.parts ?? {})
		.map((entry) => entry.commit)
		.filter((c): c is PartCommitInfo => Boolean(c));
	if (!hydrated.length) return null;
	const exact = context.projectCommit
		? hydrated.find((c) => c.commit.sha === context.projectCommit)
		: undefined;
	if (exact) return exact;
	return hydrated.sort(
		(a, b) => Date.parse(b.commit.time || '') - Date.parse(a.commit.time || '')
	)[0];
}

/** @pure Resolve commit/build metadata for the project App viewer header. */
export function resolveAppMeta(
	context: ProjectCommitBuildContext | undefined
): PartCommitBuildData | undefined {
	if (!context) return undefined;
	const pageMeta = context.parts?.ProjectsPage;
	if (pageMeta?.commit) return pageMeta;
	const commit = pickHydratedCommit(context) ?? projectCommitFallback(context);
	return commit || pageMeta ? { ...pageMeta, commit } : undefined;
}
