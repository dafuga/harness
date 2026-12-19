// @harness-uid u_2xqt2fompp
// Pure state machine for the editable Send card (PR 632 batch F).
import type {
	HomeOutgoingDraft,
	HomeOutgoingFields,
	HomeOutgoingVersion
} from './hubHomeOutgoingDraft.types';
import type {
	SendCardActions,
	SendCardLocalState,
	SendCardPhase,
	SendCardViewState,
	SendCommitResult
} from './hubSendCardState.types';

const statusLabels: Record<SendCardPhase, string> = {
	draft: 'Draft',
	editing: 'Editing',
	edited: 'Edited',
	sending: 'Sending',
	sent: 'Sent',
	discarded: 'Discarded',
	failed: 'Not sent',
	unconfirmed: 'Delivery unconfirmed'
};

const editablePhases: readonly SendCardPhase[] = ['draft', 'editing', 'edited', 'failed'];

/** Returns the URL only when it is a well-formed https address. */
export function verifiedHttpsLink(value?: string): string | undefined {
	if (!value) return undefined;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' ? url.href : undefined;
	} catch {
		return undefined;
	}
}

export function initialSendCardLocal(draft: HomeOutgoingDraft): SendCardLocalState {
	return { originalBody: draft.message.body, focused: false };
}

export function formatSettledTime(ms?: number): string | undefined {
	if (ms === undefined) return undefined;
	return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function fieldsFor(draft: HomeOutgoingDraft, body: string): HomeOutgoingFields {
	const { to, cc, subject } = draft.message;
	return { to, cc, subject, body };
}

export function hasDeliveryReceipt(draft: HomeOutgoingDraft): boolean {
	return draft.status === 'sent' && draft.delivery === 'idle' && !!draft.receipt;
}

function phaseOf(
	draft: HomeOutgoingDraft,
	local: SendCardLocalState,
	changed: boolean
): SendCardPhase {
	if (draft.status === 'sent') return hasDeliveryReceipt(draft) ? 'sent' : 'unconfirmed';
	if (draft.status === 'discarded') return 'discarded';
	if (local.uncertainRevision === draft.revision) {
		return 'unconfirmed';
	}

	if (local.sendingRevision === draft.revision) return 'sending';
	if (draft.delivery !== 'idle') return draft.delivery;
	if (local.focused) return 'editing';
	return changed ? 'edited' : 'draft';
}

function hintFor(phase: SendCardPhase): string | undefined {
	if (phase === 'editing') return 'Send uses exactly this text';
	if (phase === 'edited') return 'Save changes before reviewing this version';
	if (phase === 'draft') return 'Choose Edit to change the text';
	return undefined;
}

function receiptFor(phase: SendCardPhase, time: string | undefined, edited: boolean) {
	if (phase === 'sent') return `Sent${time ? ` ${time}` : ''}${edited ? ' · edited by you' : ''}`;
	if (phase === 'discarded') return `Discarded${time ? ` ${time}` : ''} · nothing was sent`;
	return undefined;
}

function noticeFor(draft: HomeOutgoingDraft, phase: SendCardPhase): string | undefined {
	if (phase === 'failed') {
		return draft.reason
			? `Not sent: ${draft.reason}. Nothing was delivered.`
			: 'Not sent. Nothing was delivered.';
	}
	if (phase === 'unconfirmed') {
		return 'Delivery is unconfirmed, so this card will not send it again. Check the sending service.';
	}
	if (editablePhases.includes(phase) && draft.canSend === false) {
		return 'This sending account is unavailable.';
	}
	return undefined;
}

const primaryLabels: Partial<Record<SendCardPhase, string>> = {
	failed: 'Try again',
	sending: 'Sending…'
};

function permissionsFor(phase: SendCardPhase, unlocked: boolean) {
	const canEdit = editablePhases.includes(phase);
	return {
		canEdit,
		canSend: canEdit && unlocked,
		canDiscard: canEdit,
		canRetry: phase === 'failed' && unlocked
	};
}

function labelsFor(draft: HomeOutgoingDraft, phase: SendCardPhase, local: SendCardLocalState) {
	const editedByUser = draft.message.body !== local.originalBody;
	const sentByEmail = phase === 'sent' && draft.message.channel === 'gmail';
	return {
		statusLabel: sentByEmail ? 'Sent email' : statusLabels[phase],
		primaryLabel: primaryLabels[phase] ?? 'Send',
		receiptLabel: receiptFor(phase, formatSettledTime(local.settledAt), editedByUser),
		notice: noticeFor(draft, phase)
	};
}

/** Derives everything the card shows from the host draft and its local state. */
export function deriveSendCardState(
	draft: HomeOutgoingDraft,
	local: SendCardLocalState
): SendCardViewState {
	const body = local.text ?? draft.message.body;
	const editedByUser = draft.message.body !== local.originalBody;
	const hasChanges = body !== local.originalBody;
	const phase = phaseOf(draft, local, hasChanges);
	const permissions = permissionsFor(phase, draft.canSend !== false);
	return {
		phase,
		body,
		originalBody: local.originalBody,
		editedByUser,
		hasChanges,
		...permissions,
		canUndo: hasChanges && permissions.canEdit,
		controlsDisabled: phase === 'sending' || phase === 'sent' || phase === 'discarded',
		...labelsFor(draft, phase, local),
		chipLabel: hasChanges && phase !== 'editing' ? 'Edited by you' : undefined,
		hint: hintFor(phase),
		receiptHref: phase === 'sent' ? verifiedHttpsLink(draft.receipt?.url) : undefined
	};
}

function hasUnsavedText(draft: HomeOutgoingDraft, local: SendCardLocalState): boolean {
	return local.text !== undefined && local.text !== draft.message.body;
}

async function saveAndSend(
	draft: HomeOutgoingDraft,
	local: SendCardLocalState,
	actions: SendCardActions,
	version: HomeOutgoingVersion
): Promise<SendCommitResult> {
	if (hasUnsavedText(draft, local)) {
		if (!actions.edit) return 'not-saved';
		try {
			await actions.edit(version, fieldsFor(draft, local.text ?? draft.message.body));
			return 'saved';
		} catch {
			return 'not-saved';
		}
	}
	try {
		await actions.send(version);
		return 'requested';
	} catch {
		local.uncertainRevision = version.revision;
		return 'unconfirmed';
	}
}

/** Saves edits for fresh review or sends the reviewed host version once. Ignored while a send is already in flight. */
export async function commitSend(
	draft: HomeOutgoingDraft,
	local: SendCardLocalState,
	actions: SendCardActions
): Promise<SendCommitResult> {
	if (local.sendingRevision !== undefined || !deriveSendCardState(draft, local).canSend) {
		return 'ignored';
	}
	const version = { id: draft.id, revision: draft.revision };
	local.sendingRevision = version.revision;
	local.uncertainRevision = undefined;
	try {
		return await saveAndSend(draft, local, actions, version);
	} finally {
		local.sendingRevision = undefined;
	}
}

/** Back to the agent's draft: clears the typed text and saves the original body if needed. */
export async function undoChanges(
	draft: HomeOutgoingDraft,
	local: SendCardLocalState,
	edit: NonNullable<SendCardActions['edit']>
): Promise<void> {
	local.text = local.originalBody;
	local.focused = false;
	if (draft.message.body !== local.originalBody) {
		await edit({ id: draft.id, revision: draft.revision }, fieldsFor(draft, local.originalBody));
	}
}

/** Remount local edits and confirmation whenever the reviewed message or authority changes. */
export function draftScope(draft: HomeOutgoingDraft) {
	const { id, revision, message, canSend, status, delivery } = draft;
	return JSON.stringify([id, revision, message, canSend, status, delivery]);
}
