import type { Review } from './prototypeReview.types';
import type { ExplorerPartContract } from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';

export type ProjectCategory = 'Pages' | 'Components' | 'Factories';
export type ProjectTab = ProjectCategory | 'Overview';

export type PageMeasurements = {
	sizeKB?: number;
	budgetKB?: number;
	loadSeconds?: Partial<Record<'Mac' | 'Web' | 'iPhone', number>>;
	/** Current opening time minus the previous release, in seconds. */
	changeSeconds?: number;
};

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
