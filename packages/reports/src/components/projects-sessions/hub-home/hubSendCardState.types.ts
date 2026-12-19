// @harness-uid u_2xqt2fompp
import type { HomeOutgoingActions } from './hubHomeOutgoingDraft.types';

// Types for the editable Send card state machine (PR 632 batch F).

export type SendCardPhase =
	| 'draft'
	| 'editing'
	| 'edited'
	| 'sending'
	| 'sent'
	| 'discarded'
	| 'failed'
	| 'unconfirmed';

/** Client-only state the card keeps next to the host's authoritative draft. */
export interface SendCardLocalState {
	/** The agent's draft: the text Undo changes returns to. */
	originalBody: string;
	/** The inline textbox currently has focus. */
	focused: boolean;
	/** Text typed in the box and not yet saved; undefined when there is none. */
	text?: string;
	/** Revision whose Send is in flight; locks the controls until it settles. */
	sendingRevision?: number;
	/** Revision whose Send threw, so the card cannot tell whether it was sent. */
	uncertainRevision?: number;
	/** When the draft was sent or discarded, in epoch milliseconds. */
	settledAt?: number;
}

export interface SendCardViewState {
	phase: SendCardPhase;
	/** Text shown and sent: the unsaved edit, else the saved draft body. */
	body: string;
	originalBody: string;
	/** The saved draft body differs from the agent's draft. */
	editedByUser: boolean;
	/** The shown body differs from the agent's draft. */
	hasChanges: boolean;
	canUndo: boolean;
	canEdit: boolean;
	canSend: boolean;
	canDiscard: boolean;
	canRetry: boolean;
	controlsDisabled: boolean;
	statusLabel: string;
	/** Chip under the body, for example "Edited by you". */
	chipLabel?: string;
	/** Short instruction beside the text, for example "Send uses exactly this text". */
	hint?: string;
	primaryLabel: string;
	/** Receipt line shown once sent or discarded. */
	receiptLabel?: string;
	/** Why the message is not sent, or that delivery is unknown. */
	notice?: string;
	/** Safe https link to the sent message, if the host supplied one. */
	receiptHref?: string;
}

export type SendCommitResult = 'saved' | 'ignored' | 'not-saved' | 'requested' | 'unconfirmed';

export interface SendCardActions {
	edit?: HomeOutgoingActions['edit'];
	send: HomeOutgoingActions['send'];
}
