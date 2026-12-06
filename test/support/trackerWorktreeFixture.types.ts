import type { DatabaseSync } from 'node:sqlite';
import type { fixtureRepositories } from './trackerWorktreeFixture';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';

export interface AttemptContext {
	root: string;
	state: string;
	database: DatabaseSync;
	runtime: TrackerNativeRuntimeService;
	repositories: ReturnType<typeof fixtureRepositories>;
}

export interface AttemptOptions {
	itemStatus?: 'open' | 'done';
	state?: string;
	endedAt?: number;
}
