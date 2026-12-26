// @harness-uid u_rzpjc6wqqy
import type { TrackerProvider } from '../../utils/agents-providers/parseTrackerModelSpec.types';
import type { TrackerCheckoutSpec } from '../../utils/projects-sessions/trackerCheckout.types';
import type { TrackerRunReceipt } from './tracker-dispatcher-service/runReceipt.types';

export type TrackerLaunchSource = 'manual' | 'automatic' | 'due' | 'recovery';
export type TrackerItemStatus = 'open' | 'in_progress' | 'blocked' | 'done' | 'ignored';
export type TrackerDispatchOutcome =
	| 'done'
	| 'failed'
	| 'rejected'
	| 'blocked'
	| 'timed_out'
	| 'abandoned';

export interface TrackerLaunchOptions {
	computer?: string | null;
	project?: string | null;
	repo?: string | null;
	checkout?: TrackerCheckoutSpec;
	model?: string | null;
	sensitive?: boolean;
}

export interface TrackerDispatchItemModel {
	submittedTitle?: string | null;
	explicit_model?: string | null;
	task_type?: string | null;
	/** The item's BRIEF note. */
	brief?: string | null;
}

export interface TrackerLaunchIntent {
	token: string;
	source: TrackerLaunchSource;
	target: string | null;
	scheduledPick?: TrackerLaunchPick;
}

export interface TrackerDispatchItem extends TrackerLaunchOptions, TrackerDispatchItemModel {
	id: string;
	title: string;
	notes?: string | null;
	kind: string;
	status: TrackerItemStatus;
	agent?: string | null;
	owner?: string | null;
	due?: string | null;
	start?: string | null;
	createdBy?: string;
	adapterDueOwner?: string | null;
	recurring?: boolean;
	scheduleOff?: boolean;
	scheduleHoldReason?: string;
	deleted?: boolean;
	awaitingAnswer?: boolean;
	parkedUntil?: number;
	question?: string | null;
	/** The item journal has confirmed this answer wins over the current question and block. */
	answeredCurrentBlock?: boolean;
	blockedReason?: string | null;
	closedBySource?: boolean;
	/** Journal clock identifying the current completion while the item is done. */
	completionVersion?: string;
	updatedAt?: number;
	launch?: TrackerLaunchIntent | null;
}

export interface TrackerLaunchRung {
	id: string;
	cli: TrackerProvider;
	model: string;
	effort?: string | null;
	pinned?: boolean;
	/** A watchdog relaunch of this lost run climbs one rung instead of resuming it. */
	climbFrom?: TrackerRetryAttempt;
	/** A relaunch without a handoff takes the current pin or routing, not this recorded model. */
	reroute?: boolean;
}

/** What choosing the next rung needs to know about the attempt that failed. */
export type TrackerRetryAttempt = Pick<
	TrackerRunReceipt,
	'node' | 'id' | 'rung' | 'cli' | 'model' | 'effort' | 'pinned' | 'kind'
>;

export interface TrackerLaunchPick {
	rung: TrackerLaunchRung;
	kind: string;
	reason: string;
}
