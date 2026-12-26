// @harness-uid u_ih25ghqa4z
import type { HomeBoardNote } from './homeBoard.types';
import type { HomeTaskCard, HomeTaskColumn } from './homeTaskCards.types';
import type { HomeAgent, HomeMessage, HomeOpenAsk, HomePlan, HomeReminder } from './hubHome.types';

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

export type HomeProjectPartCategory = 'Pages' | 'Components' | 'Factories';

/** One live project part (page, component, or factory) without local filesystem paths. */
export interface HomeProjectPart {
	id: string;
	title: string;
	category: HomeProjectPartCategory;
	status: string;
	summary: string;
	version?: string;
}

/** One opened project's live parts and checked-out revision on a linked computer. */
export interface HomeProjectPartsEntry {
	id: string;
	name: string;
	branch: string;
	commit: string;
	parts: HomeProjectPart[];
}

/** Optional filter to read parts for a single opened project by id. */
export interface HomeProjectPartsQuery {
	projectId?: string;
}

/** Opened projects' live parts, at most 50 projects, with the count of all of them. */
export interface HomeProjectPartsRead extends HomeReadStamp {
	projects: HomeProjectPartsEntry[];
	total: number;
}

/** Source entry before projection into a wire answer. */
export interface HomeProjectPartsSource extends HomeProjectPartsEntry {
	changedAt?: string;
}

/** A list the Hub has checked: rows it could not read were left out and counted. */
export type Checked<T> = T & { unreadable: number };
