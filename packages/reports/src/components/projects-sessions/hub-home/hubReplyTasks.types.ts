// @harness-uid u_glwdf4lpg6
import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';

/** The area a reply task belongs to. Shown as a tag only when the board is in Both. */
export type HubReplyArea = 'work' | 'personal';

/** The board or Home scope a reply task is filtered by. Mirrors HubScope. */
export type HubReplyScope = 'work' | 'personal' | 'both';

export interface HubReplyAgent {
	id: string;
	/** Name people use for the agent, for example "Family". */
	label: string;
}

export interface HubReplyReceived {
	from: string;
	/** Channel name shown to people, for example "iMessage". */
	channel: string;
	/** Already formatted by the host, for example "Fri 27 Nov, 19:12". */
	at: string;
	text: string;
}

export interface HubReplyHistoryEntry {
	/** Already formatted by the host, for example "18:40". */
	at: string;
	text: string;
}

/** A received message that needs a reply. Its id is the id of its outgoing draft. */
export interface HubReplyTask {
	id: string;
	title: string;
	area: HubReplyArea;
	agent: HubReplyAgent;
	received: HubReplyReceived;
	history: HubReplyHistoryEntry[];
	/** True when the person changed the drafted text before sending. */
	editedByUser?: boolean;
}

export interface ReplyListSummary {
	title: string;
	/** Body text for the list card, cut to the first three lines or 180 characters. */
	preview: string;
	/** True when the whole body fits in three lines and 180 characters. */
	fitsInListCard: boolean;
	/** True when a quick Send may appear on the list card. Never true unless the body fits. */
	showQuickSend: boolean;
	/** Present-tense chip label for the list card. */
	chip: 'Reply ready' | 'Your move';
}

export type ReplyTaskColumn = 'needs' | 'done';

export interface ReplyTaskState {
	id: string;
	column: ReplyTaskColumn;
	label: string;
}

export interface ReplyTaskPair {
	task: HubReplyTask;
	draft: HomeOutgoingDraft;
}
