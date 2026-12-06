// @harness-uid u_bl6xl2h4a3
import type { TrackerDispatcherService } from '../../agents-providers/TrackerDispatcherService';
import type { TrackerRunReceipt } from '../../agents-providers/TrackerDispatcherService.types';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogLaunch } from './trackerSessionHealth.types';
import type { TrackerWatchdogAlert } from './trackerHostWatchdog.types';
import type { TrackerWatchdogPort } from './trackerWatchdogPort.types';

export type TrackerWatchdogStop = (
	run: TrackerRunReceipt,
	signal: AbortSignal
) => Promise<boolean | void>;

export interface WatchdogSessionHost {
	store: TrackerPersistenceService;
	items: TrackerItemReadRepository;
	driver: TrackerWatchdogPort;
}

export interface WatchdogSessionScan {
	readItems: () => readonly TrackerItem[];
	now: () => number;
	launch?: TrackerWatchdogLaunch;
	/** Records the end of runs that stopped without closing their item. */
	settle?: TrackerDispatcherService;
	/** Cleanly stops an active run prior to escalation relaunch. */
	stop?: TrackerWatchdogStop;
	automaticEnabled?(): boolean;
	dispatchAlerts?(): readonly TrackerWatchdogAlert[];
	/** This computer's launcher cap, or null when it launches nothing. */
	slotCap?: number | null;
	idleWork?: { dispatch: TrackerDispatcherService; minutes: number };
	roots?: readonly string[];
}
