import type { DatabaseSync } from 'node:sqlite';
import type { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

export interface World {
	database: DatabaseSync;
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	request: (path: string, payload?: object) => Promise<Response>;
}
