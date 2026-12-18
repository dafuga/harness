import type {
	OutgoingDraft,
	OutgoingDraftActor,
	OutgoingDraftReviewItem,
	OutgoingDraftSink,
	OutgoingMessage
} from './outgoingDraft.types';
import {
	canonicalDraftBytes,
	canonicalDraftJson,
	parseCreateDraft,
	parseDraftEdit,
	sha256Hex
} from './outgoingDraftCodec';
import { OutgoingDraftError } from './OutgoingDraftError';
import {
	acquireAndRecordDraftSend,
	invokeDraftSink,
	recordDraftAuditNote,
	releaseDraftsFence,
	requireDraft,
	requireEditableDraft,
	requireOwnerStamp,
	resolveDraft,
	sameDraft,
	toReviewItem,
	verifyApprovedBytes
} from './outgoingDraftHelpers';
import type {
	DraftFenceContext,
	OutgoingDraftJobDeps,
	SendDraftOptions
} from './OutgoingDraftJob.types';
import { OutgoingDraftStore } from './OutgoingDraftStore';
import type { DraftVersionStamp } from './OutgoingDraftStore.types';

const CONVERSATION_ID = 'cos';

export type { OutgoingDraftJobDeps, OutgoingMessage, SendDraftOptions };

/** Worker-native outgoing drafts service: enforces exact approved bytes and B1 'drafts' fencing. */
export class OutgoingDraftJob {
	readonly #drafts: OutgoingDraftStore;
	readonly #sink: OutgoingDraftSink | undefined;
	readonly #ctx: DraftFenceContext;

	constructor(deps: OutgoingDraftJobDeps) {
		this.#drafts = new OutgoingDraftStore(deps.sql);
		this.#sink = deps.sink;
		this.#ctx = {
			fence: deps.fence,
			store: deps.store,
			holder: deps.holder ?? 'worker-drafts',
			owner: deps.owner ?? 'worker',
			now: deps.now ?? Date.now
		};
	}

	async create(input: unknown, actor: OutgoingDraftActor): Promise<OutgoingDraft> {
		const parsed = parseCreateDraft(input);
		const existing = this.#drafts.find(parsed.id);
		const messageJson = canonicalDraftJson(parsed.message);
		if (existing) {
			if (!sameDraft(existing, parsed.itemId, messageJson, actor.by))
				throw new OutgoingDraftError('draft id already in use', 409);
			return existing;
		}
		if (!this.#drafts.itemExists(parsed.itemId))
			throw new OutgoingDraftError('draft task not found', 404);
		const approvedSha256 = await sha256Hex(canonicalDraftBytes(parsed.message));
		return this.#drafts.create({
			id: parsed.id,
			itemId: parsed.itemId,
			conversationId: CONVERSATION_ID,
			by: actor.by,
			at: this.#ctx.now(),
			messageJson,
			approvedSha256
		});
	}

	list(actor: OutgoingDraftActor): OutgoingDraft[] {
		return this.#drafts.list(CONVERSATION_ID, 100, actor.kind === 'agent' ? actor.by : undefined);
	}

	show(id: string, actor: OutgoingDraftActor): OutgoingDraft {
		return resolveDraft(this.#drafts, id, actor);
	}

	reviewQueue(): OutgoingDraftReviewItem[] {
		const now = this.#ctx.now();
		return this.list({ kind: 'owner', by: 'Daniel' }).map((draft) =>
			toReviewItem(draft, now, this.#sink)
		);
	}

	async edit(input: unknown, editor: unknown, actor: OutgoingDraftActor): Promise<OutgoingDraft> {
		const stamp = requireOwnerStamp(input, actor, this.#ctx.now());
		const current = requireEditableDraft(this.#drafts, stamp);
		const nextMessage = parseDraftEdit(editor, current.message);
		const approvedSha256 = await sha256Hex(canonicalDraftBytes(nextMessage));
		const updated = requireDraft(
			this.#drafts.edit(stamp, canonicalDraftJson(nextMessage), approvedSha256)
		);
		recordDraftAuditNote(this.#ctx.store, this.#ctx.now(), updated, 'edited');
		return updated;
	}

	discard(input: unknown, actor: OutgoingDraftActor): OutgoingDraft {
		const stamp = requireOwnerStamp(input, actor, this.#ctx.now());
		const updated = requireDraft(this.#drafts.discard(stamp));
		recordDraftAuditNote(this.#ctx.store, this.#ctx.now(), updated, 'discarded');
		return updated;
	}

	withdraw(id: string, actor: OutgoingDraftActor): OutgoingDraft {
		const draft = resolveDraft(this.#drafts, id, actor);
		const stamp = { id: draft.id, revision: draft.revision, by: actor.by, at: this.#ctx.now() };
		const updated = requireDraft(this.#drafts.discard(stamp));
		recordDraftAuditNote(this.#ctx.store, this.#ctx.now(), updated, 'discarded');
		return updated;
	}

	async send(
		input: unknown,
		actor: OutgoingDraftActor,
		options: SendDraftOptions = {}
	): Promise<OutgoingDraft> {
		const stamp = requireOwnerStamp(input, actor, this.#ctx.now());
		const current = requireEditableDraft(this.#drafts, stamp);
		if (!this.#sink?.canSend(current.message))
			throw new OutgoingDraftError('sending account unavailable', 409);
		const { bytes, sha256 } = await verifyApprovedBytes(current, options);
		const generation = acquireAndRecordDraftSend(this.#ctx, current.id, current.revision, sha256);
		try {
			return await this.executeReservedSend(stamp, bytes, sha256);
		} finally {
			releaseDraftsFence(this.#ctx, generation);
		}
	}

	private async executeReservedSend(stamp: DraftVersionStamp, bytes: Uint8Array, sha256: string) {
		const attempt = crypto.randomUUID();
		const reserved = requireDraft(this.#drafts.reserve(stamp, attempt, sha256));
		recordDraftAuditNote(this.#ctx.store, this.#ctx.now(), reserved, 'approved');
		const result = await invokeDraftSink(this.#sink!, {
			draftId: reserved.id,
			revision: reserved.revision,
			attempt,
			bytes: new Uint8Array(bytes),
			sha256,
			message: reserved.message
		});
		const finished = requireDraft(
			this.#drafts.finish({ ...stamp, attempt, at: this.#ctx.now() }, result)
		);
		recordDraftAuditNote(this.#ctx.store, this.#ctx.now(), finished, result.kind);
		return finished;
	}
}
