// @harness-uid u_7ksq2tn4vw
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { trackerHostPressureHold } from './trackerHostResourceAdmission';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerHostLaunchConfig } from './nativeTrackerHostEffects.types';
import type { TrackerHostRoute } from './trackerHostLaunch.types';
import type { TrackerHostResources } from '../../../utils/projects-sessions/trackerHostResources.types';
import type { TrackerDispatchEvent } from '../../agents-providers/TrackerDispatcherService.types';

type Start<R extends { run: { item_id: string } }> = (
	reservation: R,
	signal: AbortSignal,
	instructions: string
) => Promise<TrackerDispatchEvent | undefined>;

/**
 * Admission checked the host when the launch was queued. The disk, load or RAM can change before
 * the session starts, so the host is checked again and a hold is reported as the hold itself,
 * never as a refusal by the host's provider sign-in.
 */
export function guardStartResources<R extends { run: { item_id: string } }>(
	start: Start<R>,
	context: {
		store: TrackerPersistenceService;
		config: TrackerHostLaunchConfig;
		routeFor: TrackerHostRoute;
		hostResources?: TrackerHostResources;
		now?: () => number;
	}
): Start<R> {
	const { store, config, routeFor, hostResources, now } = context;
	if (!hostResources) return start;
	const items = new TrackerItemReadRepository(store.database, now ?? Date.now);
	return async (...args) => {
		const item = items.getStored(args[0].run.item_id);
		const route = item && routeFor(item);
		const reason =
			route && trackerHostPressureHold(store.node, config, { resources: hostResources, route });
		return reason ? ({ type: 'startup-failed', reason } as const) : start(...args);
	};
}
