// @harness-uid u_ih25ghqa4z
import type { HomeBoardNote } from './homeBoard.types';
import type { HomeTaskCard, HomeTaskColumn } from './homeTaskCards.types';
import type {
	HomeAgent,
	HomeMessage,
	HomeOpenAsk,
	HomePlan,
	HomeReminder,
	HomeRun
} from './hubHome.types';

/** What a linked computer answers when asked for its open questions only. */
export interface HomeOpenAsksRead {
	/** Oldest first, at most 100. */
	asks: HomeOpenAsk[];
	/** Every open question, also when the list is cut. */
	total: number;
	/** When the computer read its Tracker, as an ISO time. */
	readAt: string;
}

/** The same once the Hub has checked it: `unreadable` questions were left out and counted. */
export interface LinkedOpenAsks extends HomeOpenAsksRead {
	unreadable: number;
}

/** One operation over the linked computers. Every state but `ready` carries no data on purpose. */
export type LinkedRead<T> =
	| { state: 'ready'; value: T; linked: number; answered: number }
	| {
			state:
				| 'not-connected'
				| 'none-linked'
				| 'list-unreadable'
				| 'no-answer'
				| 'update-app'
				| 'update-page'
				| 'tracker-unreadable';
	  };

/** One operation's outcome on the computer that ran it. */
export type HomeReadResult<T> = ({ status: 'ready' } & T) | { status: 'unavailable' };

/** When a computer read its Tracker, and the newest change it saw. Both are ISO times. */
export interface HomeReadStamp {
	readAt: string;
	changedAt: string;
}

/** Part of one column: newest change first, questions oldest first. `total` counts all of it. */
export interface HomeTasksColumn {
	column: HomeTaskColumn;
	cards: HomeTaskCard[];
	offset: number;
	total: number;
}

/** Which part of which column to read. Without it, the start of each column is read. */
export interface HomeTasksPage {
	column: HomeTaskColumn;
	offset: number;
	/** At most 50. */
	limit: number;
}

/** All five columns, done being the last seven days; or the one column that was asked for. */
export interface HomeTasksBoardRead extends HomeReadStamp {
	columns: HomeTasksColumn[];
}

/** One task. `notes` are the newest first, at most 20, without automated ones. */
export interface HomeTaskDetail {
	card: HomeTaskCard;
	notes: HomeBoardNote[];
	ask: HomeOpenAsk | null;
}

/** Null when there is no such task, or it may not be shown. */
export interface HomeTaskDetailRead extends HomeReadStamp {
	task: HomeTaskDetail | null;
}

/** The last 20 messages with Chief of Staff, oldest first. */
export interface HomeChiefMessagesRead extends HomeReadStamp {
	messages: HomeMessage[];
}

/** Soonest first, at most 100, with the count of all of them. */
export interface HomeRemindersRead extends HomeReadStamp {
	reminders: HomeReminder[];
	total: number;
}

/** Projects that need an answer first, at most 50, with the count of all of them. */
export interface HomeAgentsRead extends HomeReadStamp {
	agents: HomeAgent[];
	total: number;
}

/** Newest change first, at most 65, with the count of all of them. Documents are not included. */
export interface HomePlansRead extends HomeReadStamp {
	plans: HomePlan[];
	total: number;
}

/** Dated from `from` up to but not including `to`, in epoch ms; either may be left out. */
export interface HomeScheduleRange {
	from?: number;
	to?: number;
	offset: number;
	/** At most 100. */
	limit: number;
}

/**
 * Part of the Tracker's dated work in a range, earliest first; `total` counts all of it. Each item
 * has its next date only. Reminders have their own read, and finished runs are not listed.
 */
export interface HomeScheduleRead extends HomeReadStamp {
	runs: HomeRun[];
	offset: number;
	total: number;
	/** Whether this computer can read Claude's own schedule. False says nothing about its runs. */
	claudeConnected: boolean;
}

/** A list the Hub has checked: rows it could not read were left out and counted. */
export type Checked<T> = T & { unreadable: number };
