// @harness-uid u_exploreapi1
import type { BrowserApi } from '../../utils/browserApi';
import type {
	ExplorerOverview,
	ExplorerPartDetailFor,
	ExplorerPartKind,
	ExplorerPartSummary
} from './hubProjectPartsClient.types';

export type {
	ExplorerComponentDetail,
	ExplorerComponentSummary,
	ExplorerFactoryDetail,
	ExplorerFactorySummary,
	ExplorerOverview,
	ExplorerPageDetail,
	ExplorerPageSummary,
	ExplorerPartDetail,
	ExplorerPartDetailFor,
	ExplorerPartKind,
	ExplorerPartsData,
	ExplorerPartSummary
} from './hubProjectPartsClient.types';

const projectsRoot = '/api/projects/';

/** One pinned commit per read, matching the hosted snapshot reads. */
function partsPath(projectId: string, suffix: string): string {
	return `${projectsRoot}${encodeURIComponent(projectId)}/parts${suffix}`;
}

/**
 * Project parts overview at one commit. Refusals reject; nothing synthesized.
 * Path: GET /api/projects/:projectId/parts/overview?commit=<40hex>
 */
export function readPartsOverview(
	api: BrowserApi,
	projectId: string,
	commit: string
): Promise<ExplorerOverview> {
	return api.get<ExplorerOverview>(partsPath(projectId, '/overview'), { commit });
}

/**
 * One section list (pages, components, or factories) at one commit.
 * Path: GET /api/projects/:projectId/parts/<kind>?commit=<40hex>
 */
export function readPartsList<K extends ExplorerPartKind>(
	api: BrowserApi,
	projectId: string,
	kind: K,
	commit: string
): Promise<ExplorerPartSummary<K>[]> {
	return api.get<ExplorerPartSummary<K>[]>(partsPath(projectId, `/${kind}`), { commit });
}

/**
 * One part detail at one commit. The part id is one encoded URL segment and
 * is matched server-side against the derived index, never used as a path.
 * Path: GET /api/projects/:projectId/parts/<kind>/:partId?commit=<40hex>
 */
export function readPartsDetail<K extends ExplorerPartKind>(
	api: BrowserApi,
	projectId: string,
	kind: K,
	partId: string,
	commit: string
): Promise<ExplorerPartDetailFor<K>> {
	return api.get<ExplorerPartDetailFor<K>>(
		partsPath(projectId, `/${kind}/${encodeURIComponent(partId)}`),
		{ commit }
	);
}
