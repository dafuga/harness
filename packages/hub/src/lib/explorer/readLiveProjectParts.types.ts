import type { PageSpeedData } from '$reports/lib/projects-sessions/hub-home/pageSpeedProjection.types';
import type {
	ExplorerCodeItemSummary,
	ExplorerModulesCatalog,
	ExplorerProjectSummary
} from './readProjectCatalogData.types';
export type {
	ExplorerCodeItemSummary,
	ExplorerCodeKind,
	ExplorerDesignStepSummary,
	ExplorerModulesCatalog,
	ExplorerProjectSummary,
	ExplorerSharedModuleSummary
} from './readProjectCatalogData.types';

export type ExplorerFactoryGroup = 'hub-operations' | 'build-pipeline';
export type ExplorerPartStatus =
	| 'Live'
	| 'Complete'
	| 'Built'
	| 'Design only'
	| 'Contract'
	| 'Source';

export interface ExplorerPartContract {
	inputs: string[];
	reads?: string[];
	saves?: string[];
	outputs: string[];
	states: string[];
	errors: string[];
}

export interface ExplorerPartScreenshots {
	desktop?: string;
	phone?: string;
	tablet?: string;
}

export interface ExplorerFactorySummary {
	name: string;
	summary: string;
	group: ExplorerFactoryGroup;
	status: ExplorerPartStatus;
	stepCount: number;
	usedBy: string[];
	pageConsumers?: string[];
	contract?: ExplorerPartContract;
}

export interface ExplorerUiPartSummary {
	pageSpeed?: PageSpeedData;
	name: string;
	kind: 'page' | 'component';
	group: string;
	path: string;
	status: ExplorerPartStatus;
	usedBy: string[];
	pageConsumers?: string[];
	contract?: ExplorerPartContract;
	screenshots?: ExplorerPartScreenshots;
	captures?: { viewport: string; path: string; bytes: number; sha256: string; state: string }[];
}

export interface FactorySpecJson {
	name?: string;
	summary?: string;
	steps?: unknown[];
	interface?: {
		inputs?: { name?: string }[];
		outputs?: { name?: string }[];
		errors?: { code?: string }[];
	};
	states?: {
		nodes?: { id?: string }[];
	};
}

export interface LiveProjectPartsSnapshot {
	project: string;
	source: 'live';
	counts: {
		pages: number;
		components: number;
		factories: number;
		completeFactories: number;
	};
	pages: ExplorerUiPartSummary[];
	components: ExplorerUiPartSummary[];
	factories: ExplorerFactorySummary[];
	summary?: ExplorerProjectSummary;
	modules?: ExplorerModulesCatalog;
	code?: ExplorerCodeItemSummary[];
}

/** Local build inputs. Only the verified images are copied into the private server bundle. */
export interface WorkspaceGallery {
	directory: string;
	revision: string;
	tree: string;
	images: Record<string, string>;
}
