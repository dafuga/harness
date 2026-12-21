import { fetchProjectBuiltStatus, type ProjectBuildView } from './BuildStatusFactory';
import { fetchCommitDetail, fetchPartHistory, type PartsHistoryView } from './PartsHistoryFactory';
import type {
	BuildBadgeData,
	BuildStatusKind,
	CommitDiffData
} from '../../../components/projects-sessions/hub-home/commitBuild.types';
import type {
	PartCommitBuildData,
	PartCommitInfo,
	PartHistoryData,
	ProjectCommitBuildContext
} from '../../../components/projects-sessions/hub-home/partCommitBuild.types';

const DEFAULT_CONCURRENCY = 4;

/** @pure Convert a validated PartsHistoryView into PartCommitInfo for CommitBadge. */
export function toPartCommitInfo(view: PartsHistoryView): PartCommitInfo | null {
	if (!view.currentCommit) return null;
	return { commit: view.currentCommit, stateInfo: view.stateInfo };
}

/** @pure Convert a validated PartsHistoryView into PartHistoryData for HistoryList. */
export function toPartHistoryData(view: PartsHistoryView): PartHistoryData {
	return {
		commits: view.history.commits,
		currentSha: view.history.currentSha,
		detachedNotice: view.history.detachedNotice,
		nearestMainSha: view.history.nearestMainSha
	};
}

/** @pure Build a ProjectCommitBuildContext from a server ProjectBuildView. */
export function buildContextFromStatus(
	view: ProjectBuildView,
	handlers: Pick<
		ProjectCommitBuildContext,
		'loadPartHistory' | 'loadPartDiff' | 'onOpenCompare' | 'onOpenPr' | 'onOpenNearestMain'
	> = {}
): ProjectCommitBuildContext {
	const parts: Record<string, PartCommitBuildData> = {};
	for (const badge of view.parts) {
		parts[badge.partId] = { build: badge };
	}
	return {
		projectProgress: view.progress,
		parts,
		...handlers,
		projectCommit: view.commit ?? null,
		projectBranch: view.branch ?? null,
		...(view.branches ? { branches: view.branches } : {})
	};
}

/** @pure The app viewer header commit: the deployed build commit, using the viewer's own part summary when it matches. Never another part's latest commit. */
export function resolveAppViewerCommit(
	context: ProjectCommitBuildContext | undefined,
	ownPartId = 'ProjectsPage'
): PartCommitInfo | null {
	if (!context) return null;
	const own = context.parts?.[ownPartId]?.commit ?? null;
	const deployed = context.projectCommit?.trim();
	if (!deployed) return own;
	return own?.commit.sha === deployed ? own : deployedCommitInfo(deployed, context.projectBranch);
}

function deployedCommitInfo(sha: string, branchRaw: string | null | undefined): PartCommitInfo {
	const branch = branchRaw?.trim() || 'main';
	return {
		commit: { sha, message: '', author: '', time: '', branch },
		stateInfo: branch === 'main' ? { state: 'main' } : { state: 'branch', branch }
	};
}

/** @pure Merge a fetched part history view into an existing ProjectCommitBuildContext. */
export function mergePartHistory(
	context: ProjectCommitBuildContext,
	partId: string,
	view: PartsHistoryView
): ProjectCommitBuildContext {
	const existing = context.parts?.[partId] ?? {};
	const commit = toPartCommitInfo(view) ?? existing.commit ?? null;
	const history = toPartHistoryData(view);
	return {
		...context,
		parts: {
			...context.parts,
			[partId]: {
				...existing,
				commit,
				history,
				historyCount: history.commits.length
			}
		}
	};
}

function platformStatusKind(
	builtCount: number,
	totalCount: number,
	matchPercent: number | null
): BuildStatusKind {
	if (builtCount === 0) return 'not-built';
	if (matchPercent == null) return 'not-compared';
	return matchPercent >= 90 && builtCount === totalCount ? 'built-match' : 'built-differs';
}

function summarizePlatformStatus(
	platformId: string,
	partEntries: readonly PartCommitBuildData[]
): PartCommitBuildData | null {
	const builds = partEntries
		.map((entry) => entry.build)
		.filter((b): b is BuildBadgeData => Boolean(b));
	const commits = partEntries
		.map((entry) => entry.commit)
		.filter((c): c is PartCommitInfo => Boolean(c));
	if (!builds.length && !commits.length) return null;
	const builtCount = builds.filter(
		(b) => b.status === 'built-match' || b.status === 'built-differs' || b.status === 'not-compared'
	).length;
	const totalCount = builds.length;
	const compared = builds.filter((b) => b.matchPercent != null);
	const matchPercent = compared.length
		? Math.round(compared.reduce((sum, b) => sum + (b.matchPercent ?? 0), 0) / compared.length)
		: null;
	const latestCommit = [...commits].sort(
		(a, b) => Date.parse(b.commit.time || '') - Date.parse(a.commit.time || '')
	)[0];
	const build: BuildBadgeData | null = totalCount
		? {
				partId: platformId,
				status: platformStatusKind(builtCount, totalCount, matchPercent),
				builtCount,
				totalCount,
				builtPercent: Math.round((builtCount / totalCount) * 100),
				matchPercent,
				comparedLabel: matchPercent != null ? null : 'Not compared',
				visual: true
			}
		: null;
	return { commit: latestCommit ?? null, build };
}

/** @pure Derive per-platform commit/build status summaries from part statuses and placements. */
export function derivePlatformStatuses(
	parts: Readonly<Record<string, PartCommitBuildData>> | undefined,
	rows: readonly { part: { id: string }; on: readonly string[] }[]
): Record<string, PartCommitBuildData> {
	const result: Record<string, PartCommitBuildData> = {};
	if (!parts) return result;
	const byPlatform = new Map<string, PartCommitBuildData[]>();
	for (const row of rows) {
		const meta = parts[row.part.id];
		if (!meta) continue;
		for (const pid of row.on) {
			const list = byPlatform.get(pid) ?? [];
			list.push(meta);
			byPlatform.set(pid, list);
		}
	}
	for (const [pid, entries] of byPlatform) {
		const summary = summarizePlatformStatus(pid, entries);
		if (summary) result[pid] = summary;
	}
	return result;
}

/** Fetch live project built status and bind history/diff loaders backed by /api/explore/*. */
export async function loadProjectCommitBuild(
	projectId: string,
	send: typeof fetch = fetch
): Promise<{ view: ProjectBuildView; context: ProjectCommitBuildContext }> {
	const view = await fetchProjectBuiltStatus(projectId, send);
	const context = buildContextFromStatus(view, {
		loadPartHistory: async (partId: string): Promise<PartHistoryData | null> => {
			const res = await fetchPartHistory(partId, {}, send);
			return toPartHistoryData(res);
		},
		loadPartDiff: async (
			partId: string,
			sha: string,
			fromSha?: string
		): Promise<CommitDiffData | null> => {
			return fetchCommitDetail(sha, { part: partId, from: fromSha }, send);
		}
	});
	return { view, context };
}

/** Fetch part commit histories with bounded concurrency, skipping failures quietly. */
export async function loadPartCommitSummaries(
	partIds: readonly string[],
	options: {
		send?: typeof fetch;
		concurrency?: number;
		signal?: AbortSignal;
		onLoaded: (partId: string, view: PartsHistoryView) => void;
	}
): Promise<void> {
	const send = options.send ?? fetch;
	const limit = Math.max(1, Math.min(options.concurrency ?? DEFAULT_CONCURRENCY, 8));
	const queue = [...new Set(partIds)];
	let cursor = 0;
	async function worker() {
		while (cursor < queue.length && !options.signal?.aborted) {
			const partId = queue[cursor++];
			if (!partId) continue;
			try {
				const view = await fetchPartHistory(partId, { limit: 10 }, send);
				if (!options.signal?.aborted) options.onLoaded(partId, view);
			} catch {
				// Absence is not failure: skip parts whose history is unavailable.
			}
		}
	}
	await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, () => worker()));
}
