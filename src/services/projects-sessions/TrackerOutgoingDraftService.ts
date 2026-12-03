// @harness-uid u_4usb4rrlje
import { randomUUID } from 'node:crypto';
import { TrackerOutgoingDraftRepository } from '../../repositories/projects-sessions/TrackerOutgoingDraftRepository';
import type {
	TrackerChannelReplyOrigin,
	TrackerOutgoingDraft,
	TrackerOutgoingMessage,
	TrackerOutgoingResult,
	TrackerOutgoingRevision
} from '../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';
import { trackerItemError } from '../../utils/projects-sessions/trackerItemError';
import type {
	TrackerOutgoingActor,
	TrackerOutgoingDraftServiceOptions,
	TrackerOutgoingSender
} from './TrackerOutgoingDraftService.types';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import {
	outgoingReceipt,
	parseOutgoingDraft,
	parseOutgoingEditor,
	parseOutgoingRevision
} from './tracker-outgoing-draft-service/outgoingDraftInput';

const conversation = 'cos';
const sendConfirmationWindowMs = 5 * 60_000;

/** CoS drafts are published separately from the single owner-authorized delivery attempt. */
export class TrackerOutgoingDraftService {
	private readonly drafts: TrackerOutgoingDraftRepository;

	constructor(
		private readonly store: TrackerPersistenceService,
		private readonly options: TrackerOutgoingDraftServiceOptions = {}
	) {
		this.drafts = new TrackerOutgoingDraftRepository(store.database);
		this.drafts.initialize();
	}

	create(
		input: unknown,
		actor: TrackerOutgoingActor,
		channelReply?: TrackerChannelReplyOrigin
	): TrackerOutgoingDraft {
		const draft = parseOutgoingDraft(input);
		const message: TrackerOutgoingMessage = channelReply
			? { ...draft.message, channelReply }
			: draft.message;
		return this.store.commitLocal(() => {
			const existing = this.drafts.find(draft.id);
			if (existing) {
				if (
					existing.by !== actor.by ||
					existing.itemId !== draft.itemId ||
					!sameDraftMessage(existing.message, message)
				)
					throw trackerItemError('draft id already in use', 409);
				return { result: existing };
			}
			const item = this.store.database
				.prepare('SELECT 1 FROM items WHERE id = ? AND deleted = 0')
				.get(draft.itemId);
			if (!item) throw trackerItemError('draft task not found', 404);
			return {
				result: this.drafts.create({
					...draft,
					message,
					by: actor.by,
					at: this.now(),
					conversationId: conversation
				})
			};
		});
	}

	list(actor: TrackerOutgoingActor): TrackerOutgoingDraft[] {
		return this.drafts.list(conversation, 100, actor.kind === 'agent' ? actor.by : undefined);
	}

	/** A missing channel/account binding cannot accept an owner approval. */
	reviewQueue() {
		const now = this.now();
		return this.list({ kind: 'owner', by: 'Daniel' }).map((draft) =>
			reviewDraft(draft, now, senderFor(draft.message, this.options))
		);
	}

	edit(input: unknown, editor: unknown, actor: TrackerOutgoingActor): TrackerOutgoingDraft {
		const version = this.approval(input, actor);
		const current = currentDraft(this.drafts, version);
		const message = parseOutgoingEditor(editor, current.message);
		return this.record(() => this.drafts.edit(version, message), 'edited');
	}

	discard(input: unknown, actor: TrackerOutgoingActor): TrackerOutgoingDraft {
		const version = this.approval(input, actor);
		return this.record(() => this.drafts.discard(version), 'discarded');
	}

	async send(input: unknown, actor: TrackerOutgoingActor): Promise<TrackerOutgoingDraft> {
		const version = this.approval(input, actor);
		const current = currentDraft(this.drafts, version);
		const send = senderFor(current.message, this.options);
		if (!send) throw trackerItemError('sending account unavailable', 409);
		const attempt = randomUUID();
		const reserved = this.record(() => this.drafts.reserve(version, attempt), 'approved');
		const result = await sendDraft(send, reserved.message, attempt);
		return this.record(
			() => this.drafts.finish({ ...version, attempt, at: this.now() }, result),
			result.kind
		);
	}

	private approval(input: unknown, actor: TrackerOutgoingActor): TrackerOutgoingRevision {
		if (actor.kind !== 'owner') throw trackerItemError('owner approval required', 403);
		return { ...parseOutgoingRevision(input), by: actor.by, at: this.now() };
	}

	private record(
		apply: () => TrackerOutgoingDraft | undefined,
		outcome: 'edited' | 'approved' | 'discarded' | TrackerOutgoingResult['kind']
	) {
		return this.store.commitLocal(() => {
			const result = requireDraft(apply());
			const receipt = result.receipt ? `, receipt ${result.receipt.reference}` : '';
			return {
				result,
				operation: {
					itemId: result.itemId,
					actor: result.updatedBy,
					fields: {
						'note+': `Outgoing draft ${result.id} ${outcome} (revision ${result.revision}${receipt})`
					}
				}
			};
		});
	}

	private now() {
		return (this.options.now ?? Date.now)();
	}
}

function currentDraft(
	drafts: TrackerOutgoingDraftRepository,
	{ id, revision }: TrackerOutgoingRevision
) {
	const current = drafts.find(id);
	if (
		current?.revision !== revision ||
		current.status !== 'draft' ||
		current.delivery === 'sending' ||
		current.delivery === 'unconfirmed'
	)
		throw trackerItemError('draft changed', 409);
	return current;
}

function reviewDraft(
	draft: TrackerOutgoingDraft,
	now: number,
	sender: TrackerOutgoingSender | undefined
) {
	const expired = draft.delivery === 'sending' && now - draft.updatedAt >= sendConfirmationWindowMs;
	const delivery = expired ? ('unconfirmed' as const) : draft.delivery;
	const canSend = draft.status === 'draft' && (delivery === 'idle' || delivery === 'failed');
	return { ...draft, delivery, canSend: canSend && Boolean(sender) };
}

function senderFor(message: TrackerOutgoingMessage, options: TrackerOutgoingDraftServiceOptions) {
	return message.channelReply ? options.channelReplySender : options.provider?.(message);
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

function requireDraft(draft: TrackerOutgoingDraft | undefined) {
	if (!draft) throw trackerItemError('draft changed', 409);
	return draft;
}

async function sendDraft(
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
