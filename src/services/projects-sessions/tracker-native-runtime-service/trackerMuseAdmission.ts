// @harness-uid u_asqkg64g37
import {
	trackerManagedMuseHold,
	trackerMuseSetupHold
} from '../../../adapters/projects-sessions/tracker-tmux-adapter/trackerManagedMuseCommand';
import { trackerDeployItem } from '../../../utils/agents-providers/trackerEmberRoute';
import type { TrackerDispatchItem } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerHostLaunchConfig } from './nativeTrackerHostEffects.types';
import type { TrackerHostTarget } from './trackerHostLaunch.types';
import { trackerRouteBackend } from './trackerHostLaunchPort';

export function trackerMuseAdmission(
	config: TrackerHostLaunchConfig,
	route: TrackerHostTarget,
	item: TrackerDispatchItem,
	now: number
): string | null {
	if (trackerDeployItem(item)) return 'Ember cannot deploy to any environment';
	if ('driver' in config || !config.managed.native || trackerRouteBackend(route) !== 'native')
		return trackerMuseSetupHold;
	if (config.managed.native.egress?.items.includes(item.id))
		return 'Muse is unavailable for this Tracker item’s egress policy';
	return trackerManagedMuseHold(now);
}
