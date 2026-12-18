import type { TrackerHubStore } from '../../../models/projects-sessions/TrackerHub.types';
import type {
	OutgoingDraft,
	OutgoingDraftActor,
	OutgoingDraftReviewItem,
	OutgoingDraftSendResult,
	OutgoingDraftSink
} from './outgoingDraft.types';
import {
	canonicalDraftBytes,
	canonicalDraftJson,
	isValidReceipt,
	parseDraftRevision,
	sha256Hex
} from './outgoingDraftCodec';
import { OutgoingDraftError } from './OutgoingDraftError';
import type { DraftFenceContext, SendDraftOptions } from './OutgoingDraftJob.types';
import type { OutgoingDraftStore } from './OutgoingDraftStore';
import type { DraftVersionStamp } from './OutgoingDraftStore.types';
import { nextMonotonicHlc } from './reviewedAsksJob';

const SEND_CONFIRMATION_WINDOW_MS = 5 * 60_000;

export async function verifyApprovedBytes(
	current: OutgoingDraft,
	options: SendDraftOptions
): Promise<{ bytes: Uint8Array; sha256: string }> {
	const bytes = canonicalDraftBytes(current.message);
	const sha256 = await sha256Hex(bytes);
	if (sha256 !== current.approvedSha256) {
		throw new OutgoingDraftError('approved draft bytes mismatch', 409);
	}
	if (options.expectedSha256 && options.expectedSha256 !== sha256) {
		throw new OutgoingDraftError('approved draft hash mismatch', 409);
	}
	if (options.expectedBytes && !equalBytes(options.expectedBytes, bytes)) {
		throw new OutgoingDraftError('approved draft bytes mismatch', 409);
	}
	return { bytes, sha256 };
}

export function acquireAndRecordDraftSend(
	ctx: DraftFenceContext,
	draftId: string,
	revision: number,
	sha256: string
): number {
	const current = ctx.fence.ownerOf('drafts');
	const lease = ctx.fence.fence({
		job: 'drafts',
		action: 'acquire',
		generation: current.generation,
		operation: `acquire:drafts:${ctx.holder}:${ctx.now()}`,
		holder: ctx.holder,
		owner: ctx.owner,
		db_id: ctx.store.dbId,
		cursor: ctx.store.maxSeq()
	});
	if (!lease.allowed) throw new OutgoingDraftError('drafts job fence denied', 409);

	const recorded = ctx.fence.fence({
		job: 'drafts',
		action: 'record',
		generation: lease.generation,
		operation: `draft-send:${draftId}:${revision}`,
		holder: ctx.holder,
		owner: ctx.owner,
		result: sha256
	});
	if (!recorded.allowed || recorded.duplicate) {
		releaseDraftsFence(ctx, lease.generation);
		throw new OutgoingDraftError('duplicate or stale draft send', 409);
	}
	return lease.generation;
}

export function releaseDraftsFence(ctx: DraftFenceContext, generation: number): void {
	ctx.fence.fence({
		job: 'drafts',
		action: 'release',
		generation,
		operation: `release:drafts:${ctx.holder}:${generation}`,
		holder: ctx.holder,
		owner: ctx.owner
	});
}

export async function invokeDraftSink(
	sink: OutgoingDraftSink,
	payload: Parameters<OutgoingDraftSink['send']>[0]
): Promise<OutgoingDraftSendResult> {
	try {
		const result = await sink.send(payload);
		if (result.kind === 'failed') return result;
		if (result.kind === 'sent' && isValidReceipt(result.receipt)) return result;
	} catch {
		// Transport error may happen after the sink accepted the message.
	}
	return { kind: 'unconfirmed' };
}

export function recordDraftAuditNote(
	store: TrackerHubStore,
	now: number,
	draft: OutgoingDraft,
	outcome: string
): void {
	const receipt = draft.receipt ? `, receipt ${draft.receipt.reference}` : '';
	const note = `Outgoing draft ${draft.id} ${outcome} (revision ${draft.revision}${receipt})`;
	store.applyOps([
		{
			op_id: `draft-note:${draft.id}:${draft.revision}:${outcome}:${crypto.randomUUID()}`,
			item_id: draft.itemId,
			fields: { 'note+': note },
			hlc: nextMonotonicHlc(now, {}, store.node),
			node: store.node,
			actor: draft.updatedBy
		}
	]);
}

export function sameDraft(
	existing: OutgoingDraft,
	itemId: string,
	messageJson: string,
	by: string
): boolean {
	return (
		existing.by === by &&
		existing.itemId === itemId &&
		canonicalDraftJson(existing.message) === messageJson
	);
}

export function isEditableDraft(
	draft: OutgoingDraft | undefined,
	revision: number
): draft is OutgoingDraft {
	return (
		draft?.revision === revision &&
		draft.status === 'draft' &&
		draft.delivery !== 'sending' &&
		draft.delivery !== 'unconfirmed'
	);
}

export function resolveDraft(drafts: OutgoingDraftStore, id: string, actor: OutgoingDraftActor) {
	const prefix = id.trim().toLowerCase();
	if (!/^[0-9a-f-]{6,36}$/.test(prefix)) throw new OutgoingDraftError('invalid draft id');
	const matches = drafts.findByPrefix(prefix, actor.kind === 'agent' ? actor.by : undefined);
	if (matches.length === 0) throw new OutgoingDraftError('draft not found', 404);
	if (matches.length > 1) throw new OutgoingDraftError('ambiguous draft id', 409);
	return matches[0];
}

export function toReviewItem(
	draft: OutgoingDraft,
	now: number,
	sink: OutgoingDraftSink | undefined
): OutgoingDraftReviewItem {
	const expired =
		draft.delivery === 'sending' && now - draft.updatedAt >= SEND_CONFIRMATION_WINDOW_MS;
	const delivery = expired ? 'unconfirmed' : draft.delivery;
	const canSend =
		draft.status === 'draft' &&
		(delivery === 'idle' || delivery === 'failed') &&
		Boolean(sink?.canSend(draft.message));
	return { ...draft, delivery, canSend };
}

export function requireOwnerStamp(
	input: unknown,
	actor: OutgoingDraftActor,
	now: number
): DraftVersionStamp {
	if (actor.kind !== 'owner') throw new OutgoingDraftError('owner approval required', 403);
	return { ...parseDraftRevision(input), by: actor.by, at: now };
}

export function requireEditableDraft(
	drafts: OutgoingDraftStore,
	stamp: DraftVersionStamp
): OutgoingDraft {
	const current = drafts.find(stamp.id);
	if (!isEditableDraft(current, stamp.revision)) throw new OutgoingDraftError('draft changed', 409);
	return current;
}

export function requireDraft(draft: OutgoingDraft | undefined): OutgoingDraft {
	if (!draft) throw new OutgoingDraftError('draft changed', 409);
	return draft;
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.byteLength !== b.byteLength) return false;
	for (let i = 0; i < a.byteLength; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}
