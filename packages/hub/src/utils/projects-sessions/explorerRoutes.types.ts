import type { HubNavId } from './hubShellRoutes.types';

/** One project-parts explorer page: overview, or a list/detail per section. */
export type ExplorerPageId =
	| 'projectParts'
	| 'projectPages'
	| 'projectPageDetail'
	| 'projectComponents'
	| 'projectComponentDetail'
	| 'projectFactories'
	| 'projectFactoryDetail';

/** A parts section below the project overview. */
export type ExplorerSection = 'pages' | 'components' | 'factories';

/** One explorer route pattern; every pattern keeps Projects active in the shell. */
export interface ExplorerRoute {
	page: ExplorerPageId;
	/** Route pattern, for example `/projects/:id/parts/pages/:partId`. */
	pattern: string;
	nav: Extract<HubNavId, 'projects'>;
	section: ExplorerSection | null;
	detail: boolean;
}

/** A matched pathname: secure project and part ids, decoded once. */
export interface ExplorerMatch {
	page: ExplorerPageId;
	projectId: string;
	partId: string | null;
	section: ExplorerSection | null;
}

/** One list entry as the API names it; fields the API omits stay absent. */
export interface ExplorerEntry {
	partId?: string;
	title?: string;
	status?: string;
	buildStatus?: string;
	testStatus?: string;
}

/** Per-device preview addresses as the API names them. */
export interface ExplorerPreviews {
	desktop?: string;
	tablet?: string;
	phone?: string;
}

/** Overview counts as the API measured them. */
export interface ExplorerCounts {
	pages?: number;
	components?: number;
	factories?: number;
}

/** A named reference as the API lists it: composition, usage, consumers, ownership. */
export interface ExplorerRef {
	id?: string;
	name?: string;
	kind?: string;
}

/** One factory step: inputs, outputs and its API (or local-only note) as recorded. */
export interface ExplorerStep {
	id?: string;
	title?: string;
	inputs?: readonly string[];
	outputs?: readonly string[];
	api?: string | null;
}

/** One recorded factory run. */
export interface ExplorerLastRun {
	at?: string;
	status?: string;
	duration?: string;
}

/** Overview statuses as the API reported them. */
export interface ExplorerStatuses {
	pages?: string;
	components?: string;
	factories?: string;
}

/** ProjectParts overview bag: counts and status per section. */
export interface ProjectPartsProps {
	projectId?: string;
	projectName?: string;
	counts?: ExplorerCounts;
	statuses?: ExplorerStatuses;
}

/** ProjectPages list bag: the project's pages as the API lists them. */
export interface ProjectPagesProps {
	projectId?: string;
	pages?: readonly ExplorerEntry[];
}

/** ProjectPageDetail bag: composition, components, plan sheet, factory callouts, previews, states and build/test status. */
export interface ProjectPageDetailProps {
	projectId?: string;
	partId?: string;
	title?: string;
	composition?: readonly ExplorerRef[];
	components?: readonly ExplorerRef[];
	planSheet?: string;
	factoryCallouts?: readonly ExplorerRef[];
	previews?: ExplorerPreviews;
	states?: readonly string[];
	buildStatus?: string;
	testStatus?: string;
}

/** ProjectComponents catalog bag: the project's components as the API lists them. */
export interface ProjectComponentsProps {
	projectId?: string;
	components?: readonly ExplorerEntry[];
}

/** ProjectComponentDetail bag: design, inputs, outputs, actions, states, usage, factory ownership and screenshots. */
export interface ProjectComponentDetailProps {
	projectId?: string;
	partId?: string;
	title?: string;
	design?: string;
	inputs?: readonly string[];
	outputs?: readonly string[];
	actions?: readonly string[];
	states?: readonly string[];
	usage?: readonly ExplorerRef[];
	factoryOwnership?: ExplorerRef | null;
	screenshots?: readonly string[];
}

/** ProjectFactories list bag: the project's factories as the API lists them. */
export interface ProjectFactoriesProps {
	projectId?: string;
	factories?: readonly ExplorerEntry[];
}

/** ProjectFactoryDetail bag: steps, inputs and outputs, API per step, consumers, tests, mock mode and last runs. */
export interface ProjectFactoryDetailProps {
	projectId?: string;
	partId?: string;
	title?: string;
	steps?: readonly ExplorerStep[];
	inputs?: readonly string[];
	outputs?: readonly string[];
	consumers?: readonly ExplorerRef[];
	tests?: readonly string[];
	mockMode?: boolean;
	lastRuns?: readonly ExplorerLastRun[];
}

/** Caller-supplied props for one explorer page; only the matched bag is read. */
export interface ExplorerViews {
	projectParts?: ProjectPartsProps;
	projectPages?: ProjectPagesProps;
	projectPageDetail?: ProjectPageDetailProps;
	projectComponents?: ProjectComponentsProps;
	projectComponentDetail?: ProjectComponentDetailProps;
	projectFactories?: ProjectFactoriesProps;
	projectFactoryDetail?: ProjectFactoryDetailProps;
}

/** The ids a genuine factory-backed load is asked for. */
export interface ExplorerLoadRequest {
	page: ExplorerPageId;
	projectId: string;
	partId: string | null;
}

/**
 * The genuine API-backed source behind the explorer routes. Implementations
 * read real factory/API data (exploreapi/explorefactory); the routes supply
 * no values of their own and mount nothing without a non-empty bag.
 */
export interface ExplorerPartsSource {
	load<P extends ExplorerPageId>(
		request: ExplorerLoadRequest & { page: P }
	): Promise<ExplorerViews[P] | null>;
}

/** Why an explorer mount stayed off; null when the page may mount. */
export type ExplorerMountFailure = 'no-route' | 'no-source' | 'empty-bag' | 'source-error' | null;

/** A resolved explorer mount: matched page plus its API bag, or a failure. */
export interface ExplorerMountResult {
	match: ExplorerMatch | null;
	mount: boolean;
	bag: Readonly<NonNullable<ExplorerViews[ExplorerPageId]>> | null;
	failure: ExplorerMountFailure;
}
