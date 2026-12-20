import {
	buildCommentTaskRelayPayload,
	deriveProgressStage,
	dispatchCommentTaskRelay,
	readCommentTaskRelay
} from '../../../../../lib/factories/CommentsServerFactory.relay';
import type { CommentTaskReceipt } from '../../../../../lib/factories/CommentsServerFactory.relay.types';
import type {
	CommentTaskBundle,
	StoredCommentRecord
} from '../../../../../lib/factories/CommentsServerFactory.types';
import type { CommentsRouteCtx } from './serveComments.types';
import { commentsJson } from './serveCommentsGuard';

const TERMINAL_RECEIPTS = new Set(['updated', 'answered', 'refused']);

function nextStatusForReceipt(
	current: StoredCommentRecord['status'],
	receipt: CommentTaskReceipt,
	hasVerifiedVersion: boolean
): StoredCommentRecord['status'] {
	if (current === 'resolved') return current;
	if (receipt.state === 'working' && current === 'waiting') return 'working';
	if (receipt.state === 'updated' && hasVerifiedVersion) return 'updated';
	return receipt.state === 'answered' ? 'answered' : current;
}

/** Applies a verified Tracker receipt to a comment record without inventing unverified versions. */
export function applyReceiptToComment(
	comment: StoredCommentRecord,
	receipt: CommentTaskReceipt
): StoredCommentRecord {
	const hasVerifiedVersion = Boolean(receipt.version && receipt.evidence?.verified === true);
	const status = nextStatusForReceipt(comment.status, receipt, hasVerifiedVersion);
	const updatedVersion = hasVerifiedVersion ? receipt.version : comment.updatedVersion;
	const verifiedEvidence = hasVerifiedVersion ? receipt.evidence : comment.verifiedEvidence;
	const next: StoredCommentRecord = {
		...comment,
		status,
		taskReceipt: receipt,
		...(updatedVersion ? { updatedVersion } : {}),
		...(verifiedEvidence ? { verifiedEvidence } : {})
	};
	const progressStage = deriveProgressStage(next, receipt);
	return progressStage ? { ...next, progressStage } : next;
}

/** Sends a saved comment bundle to Tracker via signed owner action with idempotency safeguards. */
export async function sendCommentBundleToTracker(
	record: StoredCommentRecord,
	bundle: CommentTaskBundle,
	compareVersion: string | undefined,
	ctx: CommentsRouteCtx
): Promise<Response> {
	const existing = (await ctx.store.listComments(ctx.project.id)).find((c) => c.id === record.id);
	const current = existing ?? record;
	const priorReceipt =
		current.taskReceipt ?? (await ctx.store.getReceipt?.(bundle.idempotencyKey)) ?? null;
	if (priorReceipt && priorReceipt.commentId === current.id) {
		const replayed = { ...bundle, replayed: true };
		return commentsJson(
			{ comment: current, bundle: replayed, receipt: priorReceipt, replayed: true },
			200
		);
	}
	if (current.progressStage === 'sent') {
		return commentsJson(
			{
				error: 'RELAY_UNCONFIRMED',
				message: 'Prior send outcome is unconfirmed; refresh readback before retrying.',
				comment: current,
				bundle,
				receipt: null
			},
			503
		);
	}
	if (!ctx.relay?.gateway) {
		await saveDraftState(current, bundle, ctx);
		return commentsJson(
			{
				error: 'TRACKER_UNAVAILABLE',
				message: 'Tracker comments gateway is not configured.',
				comment: current,
				bundle,
				receipt: null
			},
			503
		);
	}
	return executeRelayDispatch(current, bundle, compareVersion, ctx);
}

async function saveDraftState(
	comment: StoredCommentRecord,
	bundle: CommentTaskBundle,
	ctx: CommentsRouteCtx
): Promise<void> {
	await ctx.store.saveComment?.(comment);
	if (!bundle.replayed) await ctx.store.saveBundle?.(bundle);
}

async function executeRelayDispatch(
	current: StoredCommentRecord,
	bundle: CommentTaskBundle,
	compareVersion: string | undefined,
	ctx: CommentsRouteCtx
): Promise<Response> {
	const payload = buildCommentTaskRelayPayload(current, bundle, compareVersion);
	const outcome = await dispatchCommentTaskRelay(payload, ctx.relay!);
	if (!outcome.ok) {
		const nextComment: StoredCommentRecord =
			outcome.code === 'RELAY_UNCONFIRMED' ? { ...current, progressStage: 'sent' } : current;
		await saveDraftState(nextComment, bundle, ctx);
		return commentsJson(
			{
				error: outcome.code,
				message: outcome.message,
				comment: nextComment,
				bundle,
				receipt: null
			},
			outcome.status
		);
	}
	const updated = applyReceiptToComment(current, outcome.receipt);
	await ctx.store.saveComment?.(updated);
	if (!bundle.replayed) await ctx.store.saveBundle?.(bundle);
	await ctx.store.saveReceipt?.(outcome.receipt);
	const replayed = outcome.receipt.replayed;
	return commentsJson(
		{ comment: updated, bundle, receipt: outcome.receipt, replayed },
		replayed ? 200 : 202
	);
}

function hasReceiptUpdate(
	prev: StoredCommentRecord,
	next: StoredCommentRecord,
	prior: CommentTaskReceipt
): boolean {
	return (
		next.status !== prev.status ||
		next.updatedVersion !== prev.updatedVersion ||
		next.progressStage !== prev.progressStage ||
		next.taskReceipt?.state !== prior.state ||
		next.taskReceipt?.receiptId !== prior.receiptId
	);
}

async function pollSingleReceipt(
	comment: StoredCommentRecord,
	ctx: CommentsRouteCtx
): Promise<StoredCommentRecord> {
	const prior = comment.taskReceipt;
	if (!prior || TERMINAL_RECEIPTS.has(prior.state) || comment.status === 'resolved') return comment;
	const polled = await readCommentTaskRelay(
		{
			idempotencyKey: prior.idempotencyKey,
			projectId: comment.projectId,
			commentId: comment.id,
			revision: comment.revision,
			taskId: prior.taskId
		},
		ctx.relay!
	);
	if (!polled.ok) return comment;
	const updated = applyReceiptToComment(comment, polled.receipt);
	if (hasReceiptUpdate(comment, updated, prior)) {
		await ctx.store.saveComment?.(updated);
		await ctx.store.saveReceipt?.(polled.receipt);
	}
	return updated;
}

/** Polls signed Tracker readback for comments with pending verified receipts. */
export async function refreshCommentReceipts(
	comments: readonly StoredCommentRecord[],
	ctx: CommentsRouteCtx
): Promise<StoredCommentRecord[]> {
	if (!ctx.relay?.gateway) return [...comments];
	const nextList: StoredCommentRecord[] = [];
	for (const comment of comments) nextList.push(await pollSingleReceipt(comment, ctx));
	return nextList;
}

/** Builds a receipts map indexed by idempotencyKey from stored comment records. */
export function collectCommentReceipts(
	comments: readonly Omit<StoredCommentRecord, 'replies'>[]
): Record<string, CommentTaskReceipt> {
	const receipts: Record<string, CommentTaskReceipt> = {};
	for (const comment of comments) {
		if (comment.taskReceipt) receipts[comment.taskReceipt.idempotencyKey] = comment.taskReceipt;
	}
	return receipts;
}
