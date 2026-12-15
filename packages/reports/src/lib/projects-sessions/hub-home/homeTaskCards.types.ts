// @harness-uid u_rtoimcxz7r
import type { HomeBoardCard } from './homeBoard.types';
import type { HomeOpenAsk } from './hubHome.types';

/** Every open item is in exactly one of these, and so is every item done in the last seven days. */
export type HomeTaskColumn = 'needs-you' | 'blocked' | 'progress' | 'todo' | 'done';

/** Why an open item rests: put away, asked to come back later, or waiting for a session. */
export type HomeTaskRest = 'parked' | 'snoozed' | 'queued';

/** One Tracker item as a card. `row.runId` is present only while a session has the item. */
export interface HomeTaskCard extends Omit<HomeBoardCard, 'column'> {
	column: HomeTaskColumn;
	/** What the Tracker calls it: task, plan, reminder and so on. */
	kind: string;
	/** Opaque references on the linked Mac, only for a visible board card. */
	pictureIds?: string[];
	/** Recipient only, on visible Work cards. */
	draftRecipient?: string;
	nextStep?: { scope: 'work' | 'personal'; text: string };
	rest?: HomeTaskRest;
	/** The question in "Needs you". */
	ask?: HomeOpenAsk;
	/** Chief of Staff has a question that is not released. Its text is never sent. */
	held?: true;
	/** The Tracker reported a status this Mac app does not know. */
	unknownStatus?: true;
}
