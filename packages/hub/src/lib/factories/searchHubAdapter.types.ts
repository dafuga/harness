import type { OverviewBucket } from '../../routes/api/tracker-overview/trackerOverviewCache.types';

export interface HubSearchVaultName {
	id: string;
	name: string;
	project?: string;
	updatedAt?: string;
}

export interface HubSearchAdapterOptions {
	bucket?: OverviewBucket | null;
	ownerId: string;
	now: number;
	readVaultNames?: () => Promise<readonly HubSearchVaultName[]>;
}

export interface HubSearchTaskCandidate {
	id: string;
	title: string;
	project: string;
	subtitle: string | undefined;
	status: string | undefined;
	updatedAt: string;
	route: string;
}
