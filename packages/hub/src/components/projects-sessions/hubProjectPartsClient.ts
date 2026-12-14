// @harness-uid u_exploreapi1
import type { BrowserApi } from '../../utils/browserApi';
import type {
	ExplorerOverview,
	ExplorerPartDetailFor,
	ExplorerPartKind,
	ExplorerPartSummary,
	ExplorerProofCatalog,
	ProofArtifactQuery,
	ProofQuery
} from './hubProjectPartsClient.types';
import type { AttestedMedia } from '../../../../desktop/src/models/verification-evidence/DesktopEvidence.types';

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
	ExplorerPartSummary,
	ExplorerProof,
	ExplorerProofCatalog,
	ProofArtifactQuery,
	ProofQuery
} from './hubProjectPartsClient.types';

const projectsRoot = '/api/projects/';

/** One pinned commit per read, matching the hosted snapshot reads. */
function partsPath(projectId: string, suffix: string): string {
	return `${projectsRoot}${encodeURIComponent(projectId)}/parts${suffix}`;
}

/**
 * Project parts overview at one commit (or the project's current commit when omitted).
 * Path: GET /api/projects/:projectId/parts/overview[?commit=<40hex>]
 */
export function readPartsOverview(
	api: BrowserApi,
	projectId: string,
	commit?: string
): Promise<ExplorerOverview> {
	return api.get<ExplorerOverview>(
		partsPath(projectId, '/overview'),
		commit ? { commit } : undefined
	);
}

/**
 * One section list (pages, components, or factories) at one commit (or current commit when omitted).
 * Path: GET /api/projects/:projectId/parts/<kind>[?commit=<40hex>]
 */
export function readPartsList<K extends ExplorerPartKind>(
	api: BrowserApi,
	projectId: string,
	kind: K,
	commit?: string
): Promise<ExplorerPartSummary<K>[]> {
	return api.get<ExplorerPartSummary<K>[]>(
		partsPath(projectId, `/${kind}`),
		commit ? { commit } : undefined
	);
}

/**
 * One part detail at one commit (or current commit when omitted). The part id is one encoded URL
 * segment and is matched server-side against the derived index, never used as a path.
 * Path: GET /api/projects/:projectId/parts/<kind>/:partId[?commit=<40hex>]
 */
export function readPartsDetail<K extends ExplorerPartKind>(
	api: BrowserApi,
	projectId: string,
	kind: K,
	partId: string,
	commit?: string
): Promise<ExplorerPartDetailFor<K>> {
	return api.get<ExplorerPartDetailFor<K>>(
		partsPath(projectId, `/${kind}/${encodeURIComponent(partId)}`),
		commit ? { commit } : undefined
	);
}

function proofPath(projectId: string, suffix: string): string {
	return `${projectsRoot}${encodeURIComponent(projectId)}/proof${suffix}`;
}

function proofFields(query: ProofQuery): Record<string, string> {
	return {
		branch: query.branch,
		commit: query.commit,
		mode: query.mode,
		targetId: query.targetId
	};
}

/**
 * Proof catalog of one page or component at one pinned commit: actual Playwright captures
 * that stand as proof, by state and viewport, with build, UTC capture time and hash.
 * Refusals reject; nothing synthesized, and totals are the catalog's own counts.
 * Path: GET /api/projects/:projectId/proof?branch&commit&mode&targetId
 */
export function readProofCatalog(
	api: BrowserApi,
	projectId: string,
	query: ProofQuery
): Promise<ExplorerProofCatalog> {
	return api.get<ExplorerProofCatalog>(proofPath(projectId, ''), proofFields(query));
}

function proofArtifactFields(query: ProofArtifactQuery): Record<string, string> {
	return {
		...proofFields(query),
		state: query.state,
		buildId: query.buildId,
		viewport: query.viewport,
		sha256: query.sha256,
		...(query.side ? { side: query.side } : {})
	};
}

/**
 * Same-origin path of one listed proof's bytes, for an img or lightbox. Every field is a
 * query value the server matches against its catalog; no path is taken from the caller.
 * Path: GET /api/projects/:projectId/proof/artifact?<proofFields>&state&buildId&viewport&sha256
 */
export function proofArtifactPath(projectId: string, query: ProofArtifactQuery): string {
	const fields = new URLSearchParams(proofArtifactFields(query));
	return `${proofPath(projectId, '/artifact')}?${fields.toString()}`;
}

/** Bytes of one listed proof through the authenticated API; integrity is checked server-side. */
export function readProofArtifact(
	api: BrowserApi,
	projectId: string,
	query: ProofArtifactQuery
): Promise<AttestedMedia> {
	return api.media(proofPath(projectId, '/artifact'), proofArtifactFields(query));
}
