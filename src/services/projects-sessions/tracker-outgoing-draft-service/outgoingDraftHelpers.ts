// @harness-uid u_4usb4rrlje
import type { TrackerOutgoingDraftRepository } from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository';
import type {
	TrackerOutgoingDraft,
	TrackerOutgoingMessage,
	TrackerOutgoingRevision
} from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';
import { trackerItemError } from '../../../utils/projects-sessions/trackerItemError';
import type {
	TrackerOutgoingActor,
	TrackerOutgoingDraftServiceOptions,
	TrackerOutgoingSender
} from '../TrackerOutgoingDraftService.types';
import { outgoingReceipt } from './outgoingDraftInput';

const sendConfirmationWindowMs = 5 * 60_000;

function isEditableDraft(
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

export function resolveOutgoingDraft(
	drafts: TrackerOutgoingDraftRepository,
	id: string,
	actor: TrackerOutgoingActor
): TrackerOutgoingDraft {
	const prefix = id.trim().toLowerCase();
	if (!/^[0-9a-f-]{6,36}$/.test(prefix)) throw trackerItemError('invalid draft id');
	const matches = drafts.findByPrefix(prefix, actor.kind === 'agent' ? actor.by : undefined);
	if (matches.length === 0) throw trackerItemError('draft not found', 404);
	if (matches.length > 1) throw trackerItemError('ambiguous draft id', 409);
	return matches[0];
}

export function currentDraft(
	drafts: TrackerOutgoingDraftRepository,
	version: TrackerOutgoingRevision
) {
	const { id, revision } = version;
	const current = drafts.find(id);
	if (!isEditableDraft(current, revision)) throw trackerItemError('draft changed', 409);
	return current;
}

export function reviewDraft(
	draft: TrackerOutgoingDraft,
	now: number,
	sender: TrackerOutgoingSender | undefined
) {
	const expired = draft.delivery === 'sending' && now - draft.updatedAt >= sendConfirmationWindowMs;
	const delivery = expired ? ('unconfirmed' as const) : draft.delivery;
	const canSend = draft.status === 'draft' && (delivery === 'idle' || delivery === 'failed');
	return { ...draft, delivery, canSend: canSend && Boolean(sender) };
}

export function senderFor(
	message: TrackerOutgoingMessage,
	options: TrackerOutgoingDraftServiceOptions
) {
	return message.channelReply ? options.channelReplySender : options.provider?.(message);
}

export function sameDraftMessage(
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

export function requireDraft(draft: TrackerOutgoingDraft | undefined) {
	if (!draft) throw trackerItemError('draft changed', 409);
	return draft;
}

export async function sendDraft(
	send: TrackerOutgoingSender,
	message: TrackerOutgoingMessage,
	attempt: string
) {
	try {
		const result = await send(message, attempt);
		if (result.kind === 'failed') return result;
		if (result.kind === 'sent' && outgoingReceipt.safeParse(result.receipt).success) return result;
	} catch {
		// A transport error can occur after the provider accepted the message.
	}
	return { kind: 'unconfirmed' } as const;
}
