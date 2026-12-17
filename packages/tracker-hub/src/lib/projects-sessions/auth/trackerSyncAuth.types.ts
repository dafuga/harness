import type { TrackerSyncAuth } from './trackerSyncAuth';

export interface ResolvedNodeAuth {
	auth: TrackerSyncAuth;
	scoped: boolean;
	secret: string;
}
