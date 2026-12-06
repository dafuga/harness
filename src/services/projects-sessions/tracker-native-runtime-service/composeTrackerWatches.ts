// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerWatchService } from '../TrackerWatchService';

export function composeTrackerWatches(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: () => number
): TrackerWatchService {
	const repository = new TrackerWatchRepository(store.database);
	repository.initialize();
	return new TrackerWatchService(store, items, repository, { now });
}
