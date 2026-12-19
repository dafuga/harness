// @harness-uid u_bl6xl2h4a3
import type { InboundWatchAdapter } from '../../../adapters/projects-sessions/MockInboundWatchAdapter.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerWatchRepository } from '../../../repositories/projects-sessions/TrackerWatchRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerWatchService } from '../TrackerWatchService';

export function composeTrackerWatches(
	store: TrackerPersistenceService,
	items: TrackerItemReadRepository,
	now: () => number,
	adapters: readonly InboundWatchAdapter[] = []
): TrackerWatchService {
	const repository = new TrackerWatchRepository(store.database);
	repository.initialize();
	const accounts = adapters
		.filter((adapter): adapter is InboundWatchAdapter & { account: string } =>
			Boolean(adapter.account)
		)
		.map(({ channel, account, label }) => ({ channel, account, ...(label && { label }) }));
	return new TrackerWatchService(store, items, repository, { now, accounts });
}
