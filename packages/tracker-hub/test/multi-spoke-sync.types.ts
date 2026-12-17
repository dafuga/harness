import type { DatabaseSync } from 'node:sqlite';
import type { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';

export interface SpokeHarness {
	node: string;
	database: DatabaseSync;
	runtime: TrackerNativeRuntimeService;
	sync: TrackerSpokeSyncService;
	local(path: string, method?: string, body?: object): Promise<Response>;
}
