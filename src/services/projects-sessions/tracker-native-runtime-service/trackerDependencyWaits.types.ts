import type { TrackerListedRun } from '../../../repositories/projects-sessions/TrackerRunReadRepository.types';

/** The blocked-wait fields a dependency evaluation needs; extra item fields are ignored. */
export interface TrackerDependencyWaitItem {
	id: string;
	status?: string | null;
	blocked_on?: string | null;
	blocked_owner?: string | null;
	blocked_recheck_at?: string | null;
	blocked_approval?: string | null;
	blocked_reason?: string | null;
	owner?: string | null;
}

export interface TrackerDependencyWait {
	ref: string;
	upstreamId: string | undefined;
	owner: string | null;
	recheckAt: number | null;
	/** Set when the wait is for a decision on the upstream, recorded at or after this time. */
	approvalSince: string | null;
}

export type TrackerDependencyWaitState =
	| 'ready'
	| 'active'
	| 'missed'
	| 'failed'
	| 'stale'
	| 'pending'
	| 'awaiting-approval'
	| 'unresolved';

export interface TrackerDependencyEvaluation {
	wait: TrackerDependencyWait;
	state: TrackerDependencyWaitState;
	upstream?: { id: string; status: string | null; title: string | null };
	liveRun?: TrackerListedRun;
	latestFinished?: TrackerListedRun;
}

export interface DependencyWaitStateInput {
	wait: TrackerDependencyWait;
	upstreamStatus: string | null;
	liveRun: TrackerListedRun | undefined;
	latestFinished: TrackerListedRun | undefined;
	now: number;
}

export interface BlockedWaitRow extends TrackerDependencyWaitItem {
	blocked_on: string | null;
	blocked_owner: string | null;
	blocked_recheck_at: string | null;
	blocked_reason: string | null;
	owner: string | null;
}
