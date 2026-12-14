// @harness-uid u_ih25ghqa4z
import type { HomeOpenAsk } from './hubHome.types';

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
