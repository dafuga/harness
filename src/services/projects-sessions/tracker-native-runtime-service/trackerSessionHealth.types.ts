// @harness-uid u_bl6xl2h4a3
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerTmuxWindow } from '../../../utils/projects-sessions/trackerSessionNames.types';
import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';
import type {
	TrackerDispatchResult,
	TrackerLaunchRung
} from '../../agents-providers/TrackerDispatcherService.types';
import type { WatchdogPane } from '../WatchdogPaneService.types';

export interface TrackerSessionHealthIssue {
	item_id: string;
	host: string;
	session: string | null;
	kind: 'missing' | 'launch-stuck' | 'orphan' | 'finished' | 'finished-run-pane' | 'idle-run';
	reason: string;
	identity: string;
	recover?: boolean;
	blockReason?: string;
	/** In progress with no managed run, brief, or session binding, and no intentional hold. */
	unbound?: boolean;
}

export interface TrackerSessionHealthSnapshot {
	host: string;
	now: number;
	reportUnassigned?: boolean;
	items: readonly TrackerItem[];
	panes: readonly WatchdogPane[];
	/** Hand-launched session/window names; absent means the driver did not supply them. */
	windows?: readonly TrackerTmuxWindow[];
	runs: (id: string) => readonly TrackerListedRun[];
	scheduleAt: (id: string) => number;
	linkedItems: (runId: number) => readonly string[];
	/** Panes whose finished run is judged by the run's own slot rule instead of its item. */
	judgedByRun?: ReadonlySet<string>;
	/** Items a recorded manual session binding names; absent means binding evidence is unavailable. */
	sessionBoundItems?: ReadonlySet<string>;
}

/** The caller-supplied part of a session-health snapshot; the read repository fills the rest. */
export type TrackerSessionHealthReadInput = Omit<
	TrackerSessionHealthSnapshot,
	'host' | 'items' | 'judgedByRun' | 'linkedItems' | 'reportUnassigned' | 'runs' | 'scheduleAt'
>;

export type TrackerWatchdogLaunch = (
	item: TrackerItem,
	attempt?: { token: string; rung?: TrackerLaunchRung }
) => Promise<TrackerDispatchResult>;
