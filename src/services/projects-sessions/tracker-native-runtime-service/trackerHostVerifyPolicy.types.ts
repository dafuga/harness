// @harness-uid u_bl6xl2h4a3
import type {
	TrackerHostRepository,
	TrackerManagedLaunchConfig
} from './nativeTrackerHostEffects.types';

export interface RouteSet {
	managed?: TrackerManagedLaunchConfig;
	repositories: Record<string, TrackerHostRepository>;
}
