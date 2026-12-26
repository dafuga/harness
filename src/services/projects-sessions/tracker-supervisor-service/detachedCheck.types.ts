// @harness-uid u_46eur7qage
import type { DetachedCheckRecord } from '../tracker-native-runtime-service/trackerDetachedChecks.types';

export type DetachedSharedState = 'pending' | 'passed' | 'failed' | 'cancelled' | 'missing';
export type DetachedGitHubState = 'pending' | 'passed' | 'failed';

export interface DetachedGitHubInspection {
	state: DetachedGitHubState;
	head?: string;
	run?: string;
	review?: string;
}

export interface DetachedCheckInspection {
	shared: DetachedSharedState;
	github?: DetachedGitHubInspection;
	/** The commit the shared check ran, once its result is known. */
	tested?: string;
}

export interface DetachedCheckPort {
	inspectPull?(record: Pick<DetachedCheckRecord, 'repo' | 'pr'>): Promise<DetachedGitHubInspection>;
	inspect(record: DetachedCheckRecord, signal?: AbortSignal): Promise<DetachedCheckInspection>;
	isAutoLaunchPaused?: () => boolean;
}

export interface DetachedCheckOutcome {
	itemId: string;
	action:
		| 'waiting'
		| 'stale'
		| 'missing'
		| 'failed'
		| 'superseded'
		| 'ready'
		| 'held'
		| 'review'
		| 'cleared'
		| 'deduplicated';
	reason: string;
	wakeupKey?: string;
}
