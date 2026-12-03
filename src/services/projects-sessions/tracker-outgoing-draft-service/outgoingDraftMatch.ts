// @harness-uid u_4usb4rrlje
import type {
	TrackerOutgoingDraft,
	TrackerOutgoingMessage
} from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';

/** A repeated create from the same author for the same item and message reuses its draft. */
export function sameDraft(
	existing: TrackerOutgoingDraft,
	draft: { itemId: string; message: TrackerOutgoingMessage },
	by: string
) {
	return (
		existing.by === by &&
		existing.itemId === draft.itemId &&
		sameDraftMessage(existing.message, draft.message)
	);
}

/** Only the current revision of an unsent draft can change. */
export function isEditableDraft(
	current: TrackerOutgoingDraft | undefined,
	revision: number
): current is TrackerOutgoingDraft {
	return (
		current?.revision === revision &&
		current.status === 'draft' &&
		current.delivery !== 'sending' &&
		current.delivery !== 'unconfirmed'
	);
}

function sameDraftMessage(
	existing: TrackerOutgoingMessage,
	input: TrackerOutgoingMessage
): boolean {
	if (!existing.channelReply || !input.channelReply)
		return JSON.stringify(existing) === JSON.stringify(input);
	return (
		JSON.stringify(existing.channelReply) === JSON.stringify(input.channelReply) &&
		existing.channel === input.channel &&
		existing.account === input.account &&
		existing.to[0] === input.to[0] &&
		existing.thread?.id === input.thread?.id
	);
}
