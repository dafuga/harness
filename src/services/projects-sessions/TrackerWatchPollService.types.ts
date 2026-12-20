// @harness-uid u_rbd4esrkps
import type { InboundWatchAdapter } from '../../adapters/projects-sessions/MockInboundWatchAdapter.types';
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';
import type { TrackerAdapterLease } from './TrackerAdapterPollService.types';
import type { TrackerNotificationService } from './TrackerNotificationService';

export interface TrackerWatchNotification {
	itemId: string;
	watchId: string;
	channel: TrackerWatchChannel;
	summary: string;
	unblocked: boolean;
}

export interface TrackerWatchPollOptions {
	lease: TrackerAdapterLease;
	adapters: readonly InboundWatchAdapter[];
	notifications?: TrackerNotificationService;
	notify?: (alert: TrackerWatchNotification) => Promise<void> | void;
	hostEffectsHeld?: boolean;
	now?: () => number;
	baseBackoffMs?: number;
	maxBackoffMs?: number;
}

export interface TrackerWatchChannelError {
	channel: TrackerWatchChannel;
	account?: string;
	label?: string;
	retryable: boolean;
	message: string;
	nextAllowedAt: number;
}

export interface TrackerWatchBackoffState {
	failures: number;
	nextAllowedAt: number;
}

export interface TrackerWatchPollRun {
	leased: boolean;
	skipped?: 'held' | 'lease-busy';
	delivered: number;
	duplicates: number;
	errors: TrackerWatchChannelError[];
}
