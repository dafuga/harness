import type { Actor } from 'collaboration';
import type { ExplorerPartKind } from '../../components/projects-sessions/hubProjectPartsClient.types';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import type {
	ProjectPartDetailResult,
	ProjectPartsDataModule,
	ProjectPartsListResult,
	ProjectPartsOverviewResult
} from './projectPartsData.types';

const PROJECT_UUID = /^[a-f0-9-]{36}$/;
const COMMIT_SHA = /^[a-f0-9]{40}$/;
const PART_KINDS: readonly ExplorerPartKind[] = ['pages', 'components', 'factories'];

function assertProjectId(projectId: string): void {
	if (!PROJECT_UUID.test(projectId)) hubFail('invalid-input');
}

function assertKind(kind: string): asserts kind is ExplorerPartKind {
	if (!PART_KINDS.includes(kind as ExplorerPartKind)) hubFail('invalid-input');
}

async function resolveCommit(
	runtime: HubApiRuntime,
	actor: Actor,
	projectId: string,
	commit?: string | null
): Promise<string> {
	if (commit !== undefined && commit !== null && commit !== '') {
		if (!COMMIT_SHA.test(commit)) return hubFail('invalid-input');
		return commit;
	}
	const snapshot = await runtime
		.connect()
		.projection.snapshot(actor, projectId, { branch: null, commit: null });
	return snapshot.revision.commit;
}

/** Reads project parts overview at the given commit, or resolves the project's current commit. */
export async function readPartsOverviewData(
	runtime: HubApiRuntime,
	actor: Actor,
	projectId: string,
	commit?: string | null
): Promise<ProjectPartsOverviewResult> {
	assertProjectId(projectId);
	const resolved = await resolveCommit(runtime, actor, projectId, commit);
	const parts = await runtime.connect().projection.explorerParts(actor, projectId, resolved);
	return { commit: resolved, overview: parts.overview };
}

/** Reads one project parts list (pages, components, or factories) at the given or current commit. */
export async function readPartsListData<K extends ExplorerPartKind>(
	runtime: HubApiRuntime,
	actor: Actor,
	projectId: string,
	kind: K,
	commit?: string | null
): Promise<ProjectPartsListResult<K>> {
	assertProjectId(projectId);
	assertKind(kind);
	const resolved = await resolveCommit(runtime, actor, projectId, commit);
	const parts = await runtime.connect().projection.explorerParts(actor, projectId, resolved);
	return { commit: resolved, kind, items: parts[kind] as ProjectPartsListResult<K>['items'] };
}

/** Reads one project part detail at the given or current commit. */
export async function readPartDetailData<K extends ExplorerPartKind>(
	runtime: HubApiRuntime,
	actor: Actor,
	projectId: string,
	kind: K,
	partId: string,
	commit?: string | null
): Promise<ProjectPartDetailResult<K>> {
	assertProjectId(projectId);
	assertKind(kind);
	if (!partId || !partId.trim()) return hubFail('invalid-input');
	const resolved = await resolveCommit(runtime, actor, projectId, commit);
	const detail = await runtime
		.connect()
		.projection.explorerPart(actor, projectId, resolved, kind, partId);
	return { commit: resolved, kind, detail: detail as ProjectPartDetailResult<K>['detail'] };
}

/** Binds reusable project parts data operations to a verified runtime and actor. */
export function projectPartsData(runtime: HubApiRuntime, actor: Actor): ProjectPartsDataModule {
	return {
		overview: (projectId, commit) => readPartsOverviewData(runtime, actor, projectId, commit),
		list: (projectId, kind, commit) => readPartsListData(runtime, actor, projectId, kind, commit),
		detail: (projectId, kind, partId, commit) =>
			readPartDetailData(runtime, actor, projectId, kind, partId, commit)
	};
}
