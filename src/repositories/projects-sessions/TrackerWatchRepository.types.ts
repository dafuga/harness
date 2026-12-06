// @harness-uid u_dwjfzzxmmp
import type { TrackerWatchChannel } from '../../utils/projects-sessions/redactInboundWatchSummary.types';

export type TrackerWatchState = 'active' | 'triggered' | 'paused' | 'cancelled';

export interface TrackerWatchCriteria {
	threadId?: string;
	sender?: string;
	subject?: string;
	repo?: string;
	issueNumber?: number;
	channelId?: string;
	threadTs?: string;
	chatId?: string;
}

export interface TrackerWatch {
	id: string;
	itemId: string;
	channel: TrackerWatchChannel;
	account: string;
	criteria: TrackerWatchCriteria;
	unblockOnReply: boolean;
	oneShot: boolean;
	cursor: string | null;
	state: TrackerWatchState;
	createdAt: number;
	updatedAt: number;
	triggeredAt: number | null;
}

export interface NewTrackerWatch {
	id: string;
	itemId: string;
	channel: TrackerWatchChannel;
	account?: string;
	criteria: TrackerWatchCriteria;
	unblockOnReply: boolean;
	oneShot: boolean;
	createdAt: number;
}

export interface TrackerWatchFilter {
	itemId?: string;
	channel?: TrackerWatchChannel;
	state?: TrackerWatchState;
}

export interface TrackerWatchEvent {
	watchId: string;
	externalEventId: string;
	sender: string;
	summary: string;
	receivedAt: number;
	recordedAt: number;
}

export interface TrackerWatchRow {
	id: string;
	item_id: string;
	channel: TrackerWatchChannel;
	account: string;
	criteria: string;
	unblock_on_reply: number;
	one_shot: number;
	cursor: string | null;
	state: TrackerWatchState;
	created_at: number;
	updated_at: number;
	triggered_at: number | null;
}

export interface TrackerWatchEventRow {
	watch_id: string;
	external_event_id: string;
	sender: string;
	summary: string;
	received_at: number;
	recorded_at: number;
}
