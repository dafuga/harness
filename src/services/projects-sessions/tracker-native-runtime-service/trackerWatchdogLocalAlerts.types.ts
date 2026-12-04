// @harness-uid u_bl6xl2h4a3
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';

/** Reads the hub's stale dispatch alerts. */
export type TrackerDispatchAlerts = () => readonly TrackerWatchdogAlert[];

export interface TrackerWatchdogLocalAlertOptions {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	now: () => number;
	dispatchAlerts?: TrackerDispatchAlerts;
}
