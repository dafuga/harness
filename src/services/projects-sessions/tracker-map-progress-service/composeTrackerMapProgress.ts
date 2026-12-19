// @harness-uid u_zssp4ga572
import type { TrackerAdapterPollService } from '../TrackerAdapterPollService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { TrackerMapProgressService } from '../TrackerMapProgressService';

/** Map progress rides on the GitHub adapter: same provider, same owning node, same manual switch. */
export function composeTrackerMapProgress(
	store: TrackerPersistenceService,
	adapter: TrackerAdapterPollService | undefined
): TrackerMapProgressService | undefined {
	if (!adapter?.dependencies.provider.readMapTickets) return undefined;
	const { dependencies } = adapter;
	const { provider } = dependencies;
	return new TrackerMapProgressService(store, {
		readTickets: (map, signal) => provider.readMapTickets!(map, signal),
		active: () => !dependencies.manual && adapter.status().active,
		now: dependencies.now
	});
}
