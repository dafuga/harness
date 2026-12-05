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
	TrackerOutgoingDraftServiceOptions
} from './TrackerOutgoingDraftService.types';
import type { TrackerPersistenceService } from './TrackerPersistenceService';
import {
	parseOutgoingDraft,
	parseOutgoingEditor,
	parseOutgoingRevision
} from './tracker-outgoing-draft-service/outgoingDraftInput';
import {
	currentDraft,
	requireDraft,
	resolveOutgoingDraft,
	reviewDraft,
	sameDraftMessage,
	sendDraft,
	senderFor
} from './tracker-outgoing-draft-service/outgoingDraftHelpers';

const conversation = 'cos';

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

	show(id: string, actor: TrackerOutgoingActor): TrackerOutgoingDraft {
		return resolveOutgoingDraft(this.drafts, id, actor);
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

	withdraw(id: string, actor: TrackerOutgoingActor): TrackerOutgoingDraft {
		const draft = resolveOutgoingDraft(this.drafts, id, actor);
		const version = { id: draft.id, revision: draft.revision, by: actor.by, at: this.now() };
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
			const note = `Outgoing draft ${result.id} ${outcome} (revision ${result.revision}${receipt})`;
			return {
				result,
				operation: { itemId: result.itemId, actor: result.updatedBy, fields: { 'note+': note } }
			};
		});
	}

	private now() {
		return (this.options.now ?? Date.now)();
	}
}
