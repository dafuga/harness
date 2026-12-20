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
import type { CompareSourcesLoadResult } from '$reports/lib/projects-sessions/hub-home/CompareFactory.adapter.types';
import type { CompareKey } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
import { readProjectApps } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
import type { AppEnvironmentItem } from './BrowserBar.types';

export type Sources = Extract<CompareSourcesLoadResult, { ok: true }>;
export type Reference = { review: Review } | { environment: AppEnvironmentItem; secure: boolean };

export function projectComparison(
	source: Sources,
	rightKey: CompareKey,
	leftKey: CompareKey | null,
	{ sync, page, override }: { sync: boolean; page: string; override?: number }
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
		comments: source.comments
	});
}

export async function loadComparison(
	projectId: string,
	slug = projectId,
	native?: PrototypeRevisionRequest
): Promise<Sources | null> {
	try {
		if (!native) {
			const result = await readCompareSources({ projectId, prototypeProjectSlug: slug });
			return result.ok ? result : null;
		}
		const history = await new PrototypesFactory().listImportRevisions(slug, native);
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
	} catch {
		return null;
	}
}

export async function openReference(
	source: Sources,
	key: CompareKey,
	allowedHosts?: readonly string[],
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
			preferredEnvironment: target.envId
		});
		const environment = result.ok && result.environments.find((row) => row.id === target.envId);
		if (!result.ok || !environment || result.revision !== source.revision)
			throw Error('Environment changed');
		return { environment, secure: result.openInSecureBrowser };
	}
	return readBuild(source, key, target.version, allowedHosts);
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
	allowedHosts?: readonly string[]
): Promise<Reference> {
	const { projectId, buildsRevision } = source;
	if (!buildsRevision) throw Error('Unknown build');
	const build = source.builds.find((row) => row.version === version);
	if (!build?.openable) throw Error('Unavailable build');
	const result = await openCompareBuild({
		projectId,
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
