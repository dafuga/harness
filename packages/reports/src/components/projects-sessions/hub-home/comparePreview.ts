import {
	parseCompareKey,
	prepareComparison
} from '$reports/lib/projects-sessions/hub-home/CompareFactory';
import { mapPrototypeHistory } from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter.schemas';
import type { PrototypeRevisionRequest } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
import {
	readCompareSources,
	openCompareBuild
} from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter';
import type {
	CompareFetcher,
	CompareSourcesLoadResult
} from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter.types';
import type {
	CompareCommentInput,
	CompareKey
} from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
import { readProjectApps } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
import type { AppEnvironmentItem } from './BrowserBar.types';

export type Sources = Extract<CompareSourcesLoadResult, { ok: true }>;
export type Reference = { review: Review } | { environment: AppEnvironmentItem; secure: boolean };

export const selectActiveCompareComment = (
	source: Sources,
	activeCommentId?: string | null
): CompareCommentInput | null =>
	(activeCommentId
		? source.comments.find((c) => c.id === activeCommentId)
		: source.comments.find((c) => Boolean(c.comparedWith))) ?? null;
export {
	hasActiveCompareComments,
	refreshCompareSources as refreshComparison,
	watchCompareSources as watchComparisonRefresh
} from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter.refresh';

export function projectComparison(
	source: Sources,
	rightKey: CompareKey,
	leftKey: CompareKey | null,
	{
		sync,
		page,
		override,
		activeCommentId
	}: { sync: boolean; page: string; override?: number; activeCommentId?: string | null }
) {
	const current = [{ name: page }];
	const withPages = <T extends { pages?: readonly { name: string }[] }>(row: T) => ({
		...row,
		pages: row.pages?.length ? row.pages : current
	});
	const available = source.prototypeVersions;
	const single = rightKey.startsWith('p:') && available.length === 1;
	return prepareComparison({
		projectId: source.projectId,
		authorized: true,
		rightKey,
		leftKey: leftKey ?? (single ? rightKey : null),
		sync,
		currentPageIndex: 0,
		leftPageOverride: override,
		rightPages: current,
		environments: source.environments.map(withPages),
		builds: source.builds.map(withPages),
		prototypeVersions: available.map(withPages),
		comments: source.comments,
		activeCommentId
	});
}

async function loadNativeComparison(
	projectId: string,
	slug: string,
	native: PrototypeRevisionRequest,
	signal?: AbortSignal
): Promise<Sources | null> {
	const history = await new PrototypesFactory().listImportRevisions(slug, native);
	if (signal?.aborted) return null;
	const mapped = mapPrototypeHistory(history);
	if (!mapped) return null;
	return {
		ok: true,
		projectId,
		revision: mapped.latestRevision,
		buildsRevision: null,
		builds: [],
		environments: [],
		comments: [],
		prototypeVersions: mapped.versions
	};
}

export async function loadComparison(
	projectId: string,
	slug = projectId,
	native?: PrototypeRevisionRequest,
	options?: { fetcher?: CompareFetcher; readonly refresh?: boolean; readonly signal?: AbortSignal }
): Promise<Sources | null> {
	const { signal, fetcher, refresh } = options ?? {};
	if (signal?.aborted) return null;
	try {
		if (native && !fetcher) return await loadNativeComparison(projectId, slug, native, signal);
		const result = await readCompareSources({
			projectId,
			prototypeProjectSlug: slug,
			fetcher,
			refresh,
			signal
		});
		return result.ok ? result : null;
	} catch {
		return null;
	}
}

type Access = { allowedHosts?: readonly string[]; fetcher?: CompareFetcher };
export async function openReference(
	source: Sources,
	key: CompareKey,
	{ allowedHosts, fetcher }: Access = {},
	native?: PrototypeRevisionRequest
): Promise<Reference> {
	const target = parseCompareKey(key);
	if (!target) throw Error('Unknown comparison target');
	const { projectId } = source;
	if (target.kind === 'prototype')
		return readPrototype(source, target.planId, target.version, native);
	if (target.kind === 'environment') {
		const result = await readProjectApps({
			projectId,
			allowedHosts,
			fetcher,
			preferredEnvironment: target.envId
		});
		const environment = result.ok && result.environments.find((row) => row.id === target.envId);
		if (!result.ok || !environment || result.revision !== source.revision)
			throw Error('Environment changed');
		return { environment, secure: result.openInSecureBrowser };
	}
	return readBuild(source, key, target.version, { allowedHosts, fetcher });
}
async function readPrototype(
	source: Sources,
	planId: string,
	revision: string,
	native?: PrototypeRevisionRequest
): Promise<Reference> {
	const version = source.prototypeVersions.find(
		(row) => row.planId === planId && (row.revision ?? row.version) === revision
	);
	if (!version?.revision) throw Error('Unknown prototype revision');
	return {
		review: await new PrototypesFactory().readImportRevision(planId, version.revision, native)
	};
}
async function readBuild(
	source: Sources,
	key: CompareKey,
	version: string,
	{ allowedHosts, fetcher }: Access
): Promise<Reference> {
	const { projectId, buildsRevision } = source;
	if (!buildsRevision) throw Error('Unknown build');
	const build = source.builds.find((row) => row.version === version);
	if (!build?.openable) throw Error('Unavailable build');
	const result = await openCompareBuild({
		projectId,
		fetcher,
		expectedRevision: buildsRevision,
		version: build.version,
		idempotencyKey: crypto.randomUUID()
	});
	if (
		!result.ok ||
		result.intent.version !== build.version ||
		result.intent.commit !== build.commit ||
		result.intent.currentRevision !== buildsRevision ||
		!result.intent.address
	)
		throw Error('Build changed');
	return {
		environment: {
			id: key,
			name: 'Build',
			version: build.version,
			address: result.intent.address,
			state: 'ready',
			canBeOpened: 'yes',
			allowedHosts
		},
		secure: false
	};
}

export function compareNote(
	view: ReturnType<typeof prepareComparison>,
	page: string,
	spot?: { side: string; x?: number; y?: number }
) {
	const coordinates =
		spot?.x != null && spot.y != null
			? ' ' + Math.round(spot.x * 100) + '%, ' + Math.round(spot.y * 100) + '%'
			: '';
	return [
		'Compare',
		view.left.label,
		'vs',
		view.right.label,
		page,
		spot ? spot.side + coordinates : 'whole page'
	].join(' · ');
}
