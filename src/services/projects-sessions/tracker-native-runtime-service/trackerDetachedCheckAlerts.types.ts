import type { DetachedCheckRecord } from './trackerDetachedChecks.types';

export interface DetachedCheckAlertInput {
	record: DetachedCheckRecord;
	at: number;
	detail: string;
	counted?: string;
	/** The hold that keeps a fully verified item blocked. */
	hold?: string;
}

export interface DetachedCheckStatePatch {
	state: DetachedCheckRecord['state'];
	at: number;
	head?: string | null;
	githubRun?: string | null;
	wakeupKey?: string | null;
}
