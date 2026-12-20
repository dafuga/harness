import type { PageSpeedData } from './pageSpeedProjection.types';
import type { Review } from './prototypeReview.types';
import type { ExplorerPartContract } from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';

export type ProjectCategory = 'Pages' | 'Components' | 'Factories';
export type ProjectTab = ProjectCategory | 'Platforms' | 'Overview';

export type PageMeasurements = PageSpeedData;

export type ProjectPart = {
	pageSpeed?: PageMeasurements;
	work?: { running: number; queued: number };
	id: string;
	version?: string;
	title: string;
	category: ProjectCategory;
	status: string;
	summary: string;
	usedBy?: string[];
	image?: string;
	thumbnail?: () => Promise<string>;
	published?: Review;
	contract?: ExplorerPartContract & { reads?: string[]; saves?: string[] };
};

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
export function measurements(
	row: object,
	category: ProjectPart['category']
): PageMeasurements | undefined {
	if (category !== 'Pages') return;
	if (!('pageSpeed' in row) || !row.pageSpeed || typeof row.pageSpeed !== 'object') return;
	return row.pageSpeed as PageMeasurements;
}
