// @harness-uid u_72zuy2swaz
import type { HubMessageStatus } from '../../../../../../src/utils/projects-sessions/hubSessionMessages.types';

/** What Home sends to the linked computer, and the receipt that comes back. */
export interface HomeChatInput {
	id: string;
	agentId: string;
	itemId: string;
	/** `message` is typed into Chief of Staff's or one live run's prompt; a note is only stored. */
	kind:
		| 'job-pause'
		| 'job-resume'
		| 'job-run'
		| 'feedback'
		| 'task-create'
		| 'task-done'
		| 'task-reopen'
		| 'note'
		| 'answer'
		| 'message'
		| 'reminder-edit'
		| 'reminder-cancel'
		| 'reminder-create'
		| 'reminder-done'
		| 'reminder-snooze';
	question: string | null;
	reminderVersion?: string;
	jobVersion?: string;
	/** Exact linked work project, required only for task-create. */
	project?: string;
	taskVersion?: string;
	undoOf?: string;
	text: string;
	/** The exact live run a session message is for; Chief of Staff's need none. */
	runId?: string;
	/** A tapped option's 1-based number. The text then carries that option's label. */
	option?: number;
	confirmed?: boolean;
	/** Optional screenshot attached to a request for changes on a ready artifact. */
	reviewScreenshot?: string;
	/** A reminder tap: the armed time the button showed, and for a snooze the new time. */
	armed?: string;
	until?: string;
}

/** The Mac assigns the source of an answer at its trusted entry point. */
export type HomeAnswerOrigin = 'web' | 'mac' | 'iphone' | 'paired-device';

export type HomeChatStatus = 'queued' | 'sent' | 'refused' | 'unconfirmed';

export interface HomeChatReceipt {
	id: string;
	status: HomeChatStatus;
	/** The Tracker id of a stored Hub message. */
	messageId?: string;
}

export interface HomeMessage {
	id: string;
	text: string;
	at: string;
	from: 'agent' | 'you';
	/** A Hub message's Tracker id; its receipt and replies are keyed to it. */
	messageId?: string;
	/** Where a Hub message got to: stored, typed into the session, answered, or refused. */
	status?: HubMessageStatus;
	/** Why a refused message was not delivered. */
	reason?: string;
	/** The Hub message a session's reply answers. */
	replyTo?: string;
}
