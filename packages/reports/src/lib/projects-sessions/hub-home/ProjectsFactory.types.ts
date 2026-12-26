import type { PageSpeedData } from './pageSpeedProjection.types';
import type { Review } from './prototypeReview.types';
import type {
	ExplorerCodeItemSummary,
	ExplorerModulesCatalog,
	ExplorerPartContract,
	ExplorerProjectSummary
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
export type {
	ExplorerCodeItemSummary,
	ExplorerModulesCatalog,
	ExplorerProjectSummary
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';

export type ProjectCategory = 'Pages' | 'Components' | 'Factories';
export type ProjectTab = ProjectCategory | 'Modules' | 'Code' | 'Platforms' | 'Overview';

export type PageMeasurements = PageSpeedData;

export type ProjectPart = {
	pageSpeed?: PageMeasurements;
	work?: { running: number; queued: number };
	id: string;
	branch?: string;
	commit?: string;
	version?: string;
	title: string;
	category: ProjectCategory;
	status: string;
	summary: string;
	usedBy?: string[];
	pageConsumers?: string[];
	image?: string;
	thumbnail?: () => Promise<string>;
	published?: Review;
	contract?: ExplorerPartContract & { reads?: string[]; saves?: string[] };
};

export interface ProjectCatalogData {
	parts: ProjectPart[];
	summary?: ExplorerProjectSummary;
	modules?: ExplorerModulesCatalog;
	code?: ExplorerCodeItemSummary[];
}

export type ExplorerResult = ProjectPart[] | ProjectCatalogData;

export interface ProjectOverviewTask {
	id: string;
	title: string;
	quietLine: string;
	dotColor?: 'warn' | 'info' | 'ok';
}

export interface ProjectOverviewData {
	counts: {
		needsYou: number | null;
		inProgress: number | null;
		todo: number | null;
		blocked: number | null;
		done: number | null;
	};
	tasks: ProjectOverviewTask[];
	plansAndJobs: ProjectOverviewTask[];
	agents: ProjectOverviewTask[];
}
/** A part's published design version, when its row carries one at this revision. */
export function partVersion(row: {
	planned: boolean;
	kind: string;
	latestVersion: string | null;
}): string | undefined {
	return !row.planned && ['page', 'component', 'layout', 'shell'].includes(row.kind)
		? (row.latestVersion ?? undefined)
		: undefined;
}

export function measurements(
	row: object,
	category: ProjectPart['category']
): PageMeasurements | undefined {
	if (category !== 'Pages') return;
	if (!('pageSpeed' in row) || !row.pageSpeed || typeof row.pageSpeed !== 'object') return;
	return row.pageSpeed as PageMeasurements;
}
