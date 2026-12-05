// @harness-uid u_6pplddl5ap
export interface TrackerWatchedPull {
	repo: string;
	number: number;
	url: string;
	title: string;
	body?: string;
	headRefName?: string;
	headRefOid?: string;
	updatedAt: string;
	isDraft?: boolean;
	state?: 'open' | 'closed' | 'merged';
}

export interface TrackerWatchedMap {
	id: string;
	repo: string;
	number: number;
	title: string;
	percent: number;
	openPullNumbers?: readonly number[];
}

export interface TrackerPullWatchSource {
	readPulls?(signal: AbortSignal): Promise<readonly TrackerWatchedPull[]>;
	readMaps?(signal: AbortSignal): Promise<readonly TrackerWatchedMap[]>;
	pollIntervalMs?: number;
}
