export type PersonalScope = 'work' | 'personal' | 'both';
export type PersonalAgentScope = 'work' | 'personal';
export type DraftStatus = 'draft' | 'sent' | 'discarded' | 'failed';
export type ReplyColumn = 'todo' | 'done';

export interface PersonalAgent {
	id: string;
	name: string;
	kind: 'person' | 'agent';
	scope: PersonalAgentScope;
	follows: string[];
	tools: string[];
	channels: string[];
}

export interface DraftHistoryEntry {
	at: string;
	kind: 'created' | 'edited' | 'sent' | 'discarded' | 'failed';
}

export interface PersonalReceipt {
	at: string;
	mock: true;
	editedByUser: boolean;
}

/** A Send card. `originalBody` keeps the agent's first text so Undo can restore it. */
export interface PersonalDraft {
	id: string;
	revision: number;
	agentId: string;
	channel: string;
	to: string;
	body: string;
	originalBody: string;
	status: DraftStatus;
	editedByUser: boolean;
	replyTaskId: string | null;
	failureReason: string | null;
	receipt: PersonalReceipt | null;
	history: DraftHistoryEntry[];
}

export interface PersonalReplyTask {
	id: string;
	title: string;
	agentId: string;
	column: ReplyColumn;
	draftId: string;
}

export interface PersonalReminder {
	id: string;
	title: string;
	dueAt: string;
	scope: PersonalAgentScope;
}

export interface PersonalCalendarItem {
	id: string;
	title: string;
	startsAt: string;
	scope: PersonalAgentScope;
}

export interface PersonalChessGame {
	agentId: string;
	fen: string;
	lastMove: { from: string; to: string; san: string };
}

export interface PersonalDelivery {
	channel: string;
	to: string;
	body: string;
	at: string;
}

/** Everything the store holds in memory. Plain data only; no ports or handles. */
export interface PersonalStoreState {
	scope: PersonalScope;
	agents: PersonalAgent[];
	drafts: PersonalDraft[];
	replyTasks: PersonalReplyTask[];
	reminders: PersonalReminder[];
	calendarItems: PersonalCalendarItem[];
	chess: PersonalChessGame | null;
	deliveries: PersonalDelivery[];
	sequence: number;
}

export interface PersonalMockSnapshot {
	mock: true;
	scope: PersonalScope;
	agents: PersonalAgent[];
	drafts: PersonalDraft[];
	replyTasks: PersonalReplyTask[];
	reminders: PersonalReminder[];
	calendarItems: PersonalCalendarItem[];
	chess: PersonalChessGame | null;
}

/** Read side of the personal tools. The mock implementation returns fixtures only. */
export interface PersonalToolReadPort {
	read(): { reminders: PersonalReminder[]; calendarItems: PersonalCalendarItem[] };
}

/** Send side of the personal channels. The mock implementation records a fake delivery. */
export interface PersonalSendPort {
	deliver(message: { channel: string; to: string; body: string }): { at: string };
}

export interface PersonalMockStoreOptions {
	now?: () => string;
	/** Tripwire for a caller that tries to wire a live adapter. The store never calls it itself. */
	onRealAdapterConstructed?: () => never;
}

/** One error class for the store. `kind` tells the HTTP layer which status to return. */
export class PersonalMockStoreError extends Error {
	constructor(
		readonly kind: 'not-found' | 'revision-conflict',
		message: string
	) {
		super(message);
		this.name = 'PersonalMockStoreError';
	}
}
